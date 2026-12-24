// Everything beyond the horizon. SPOILERS below: this file is the planet's secret.
import * as THREE from 'three';
import { U, GLSL, SUN_DIR, rng, GLASS_R } from './core.js';

const LAMP = SUN_DIR.clone().multiplyScalar(4300);
export const GLOBES = [
  { x: 950, r: 1150, s: 0, pal: ['#0f3f4a', '#2f8f7d', '#cfe3b0', '#f6f0dc'], sea: .42, glow: '#ffd9a0' },
  { x: -5250, r: 860, s: 0, pal: ['#3b1c22', '#8a3a2c', '#d88a4a', '#f7d9a4'], sea: 0, glow: '#ffb070' },
  { x: 4700, r: 960, s: 0, pal: ['#16243f', '#5a78a8', '#c6d8ea', '#ffffff'], sea: .5, glow: '#a8d0ff' },
  { x: 8600, r: 800, s: 0, pal: ['#1d2a14', '#4a7030', '#a8b858', '#e8e0a0'], sea: .3, glow: '#e8ffb0' },
  { x: -9200, r: 900, s: 0, pal: ['#2a1238', '#7a3a88', '#d080b0', '#ffd0e0'], sea: .38, glow: '#ffb8f0' },
  { x: -1800, r: 820, s: 1, pal: ['#3a3020', '#8a7040', '#e0c070', '#fff0c0'], sea: .2, glow: '#ffe0a0' },
  { x: 2700, r: 680, s: 1, pal: ['#0a2a2a', '#1a6a5a', '#60d0a0', '#d0ffe8'], sea: .55, glow: '#90ffe0' },
  { x: -6000, r: 720, s: 1, pal: ['#1a1a24', '#44485c', '#9aa0b8', '#e8ecff'], sea: 0, glow: '#c0c8ff' },
  { x: 6600, r: 760, s: 1, pal: ['#40160c', '#a03818', '#f08030', '#ffe080'], sea: 0, glow: '#ff9050' },
  { x: 300, r: 640, s: 2, pal: ['#102038', '#305890', '#80b0e0', '#f0f8ff'], sea: .6, glow: '#b0d8ff' },
  { x: -3900, r: 700, s: 2, pal: ['#202a10', '#607820', '#c0c040', '#fff8b0'], sea: .1, glow: '#f8ffa0' },
  { x: 4600, r: 700, s: 2, pal: ['#301020', '#803050', '#e07080', '#ffd8c8'], sea: .35, glow: '#ffa8a8' },
];
const SHELF_Y = [250, 3350, 6500], SHELF_Z = -5500;

const ROOM = /* glsl */`
${GLSL}
uniform vec3 uCamW;uniform float uGlint,uKeep;
const vec3 LAMP=vec3(${LAMP.toArray().map(v => v.toFixed(1)).join(',')});
// the great window, east: an arch in the plane x=9400
float windowMask(vec2 q){ // q = (z,y)
  vec2 c=vec2(-2300.,900.); vec2 p=(q-c)/vec2(2600.,1.); float w=1.-smoothstep(.985,1.,abs(p.x));
  float top=5200.+2600.*sqrt(max(0.,1.-p.x*p.x)); float h=step(0.,p.y)*(1.-smoothstep(top-60.,top,p.y));
  float mu=smoothstep(.030,.040,abs(fract(p.x*2.+.5)-.5)*.5)*smoothstep(55.,75.,abs(mod(p.y+650.,1300.)-650.)); 
  return w*h*mu; }
vec3 nightOut(vec3 d){ // what is outside the window
  vec2 p=vec2(d.z,d.y)/max(d.x,.05); float st=0.; for(int i=0;i<3;i++){ vec2 g=p*(38.+float(i)*31.); vec2 c=floor(g); vec2 o=h22(c+float(i)*17.); float m=pow(h21(c+3.7),14.); st+=m*smoothstep(.09,.0,length(fract(g)-.2-.6*o))*3.; }
  float band=exp(-pow((p.y-.62-p.x*.55)*3.4,2.)); float neb=fbm2(p*4.+3.); vec3 c=vec3(.030,.055,.12)*(1.1-.4*p.y);
  c+=band*(vec3(.35,.42,.75)*neb*neb*1.5+vec3(.9,.45,.35)*pow(fbm2(p*7.+9.),3.)*1.6); vec2 mp=p-vec2(-.45,.72); float md=length(mp); c+=vec3(1.5,1.6,1.8)*smoothstep(.062,.058,md)*(.55+.6*fbm2(mp*50.))+vec3(.25,.32,.5)*exp(-md*7.); return c+st; }
vec3 dayVeil(vec3 d,float shade,float k){ return skyBase(d)*(1.+(shade-.5)*k); }
`;

export class Backdrop {
  constructor(renderer) {
    this.r = renderer; this.scene = new THREE.Scene(); this.u = { ...U, uCamW: { value: new THREE.Vector3() }, uKeep: { value: 0 }, uGlint: { value: 0 } };
    this.cam = new THREE.PerspectiveCamera(60, 1, 60, 60000);
    const S = this.scene; const mat = (vs, fs, o = {}) => new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: vs, fragmentShader: ROOM + fs, ...o });
    const VD = `varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*1000.,1.);gl_Position=p.xyww;}`;
    // 1. air
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat(VD, `varying vec3 vD;void main(){vec3 d=normalize(vD);gl_FragColor=vec4(mix(nightBase(d)*1.0,skyBase(d),uDay),1.);}`, { side: THREE.BackSide, depthTest: false, depthWrite: false })); sky.renderOrder = -100; sky.frustumCulled = false; S.add(sky);

    const VW = `attribute vec3 color;varying vec3 vP,vN,vC;varying vec2 vUv;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vN=normalize(mat3(modelMatrix)*normal);vC=color;vUv=uv;gl_Position=projectionMatrix*viewMatrix*w;}`;
    const LITE = `varying vec3 vP,vN,vC;varying vec2 vUv;
      vec3 room(vec3 alb,vec3 N,float spec,float warm){ vec3 V=normalize(uCamW-vP); vec3 W=normalize(vec3(9400.,4200.,-2300.)-vP); vec3 c=alb*vec3(.16,.23,.42)*(sat(dot(N,W)*.75+.25))*1.15; vec3 H=normalize(W+V); c+=vec3(.35,.48,.8)*pow(sat(dot(N,H)),60.)*spec;
        vec3 L=normalize(LAMP-vP); c+=alb*vec3(1.6,.75,.3)*sat(dot(N,L))*uGlint*.35; c+=alb*vec3(.030,.022,.018)*(1.+N.y); c+=alb*vec3(1.,.55,.25)*warm; return c; }`;
    // 2. furniture: shelves, uprights, back wall, table, books
    const parts = []; const box = (x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d, 1, 1, 1); g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); tint(g, c); parts.push(g); };
    const wood = '#5a3a26', dark = '#2c1c14', brass = '#c79a4a';
    for (const y of SHELF_Y) { box(0, y - 90, SHELF_Z, 26000, 180, 2300, wood); box(0, y - 60, SHELF_Z + 1165, 26000, 60, 40, brass); }
    box(0, 9700, SHELF_Z, 26000, 260, 2500, wood);
    for (const x of [-12800, -7300, 7400, 12800]) box(x, 4000, SHELF_Z + 100, 420, 12500, 2500, dark);
    box(0, 4000, SHELF_Z - 1250, 27000, 13000, 100, '#38261c');
    // table
    { const g = new THREE.BoxGeometry(10250, 240, 10300, 1, 1, 1); g.translate(-3875, -220, 850); tint(g, '#4a2e1e'); parts.push(g); }
    const R = rng(9); const bookC = ['#5a2a2a', '#27404a', '#6a5a30', '#3a3050', '#2a4a36', '#7a3a24'];
    for (let s = 0; s < 3; s++) for (const [a, b] of [[-12400, -10400], [-3700, -2900], [6200, 7100], [9800, 12500]]) { let x = a; while (x < b) { const w = 110 + R() * 170, h = 1100 + R() * 900, gl = GLOBES.some(g => g.s === s && Math.abs(g.x - x) < g.r + 260); if (!gl) { const c = bookC[R() * 6 | 0]; box(x, SHELF_Y[s] + h / 2, SHELF_Z - 200, w * .94, h, 1100, c, 0, 0, R() < .1 ? .08 : 0); box(x, SHELF_Y[s] + h * .8, SHELF_Z + 352, w * .8, 40, 6, brass); } x += w; } }
    // window wall, east
    { const sh = new THREE.Shape(); sh.moveTo(-14000, -600); sh.lineTo(12000, -600); sh.lineTo(12000, 14000); sh.lineTo(-14000, 14000); sh.lineTo(-14000, -600); const h = new THREE.Path(); h.moveTo(-4900, 900); h.lineTo(-4900, 6100); h.absellipse(-2300, 6100, 2600, 2600, Math.PI, 0, true); h.lineTo(300, 900); h.lineTo(-4900, 900); sh.holes.push(h); const g = new THREE.ExtrudeGeometry(sh, { depth: 900, bevelEnabled: true, bevelSize: 160, bevelThickness: 160, bevelSegments: 3, curveSegments: 40 }); g.rotateY(-Math.PI / 2); g.translate(10500, 0, 0); tint(g, '#6a6470'); parts.push(g); }
    const furn = new THREE.Mesh(merge(parts), mat(VW, LITE + `void main(){ vec3 d=normalize(vP-uCamW); vec3 N=normalize(vN); vec3 a=vC*vC; float gr=fbm2(vec2(dot(vP,vec3(.0009,.00005,.0004))*3.,dot(vP,vec3(.00004,.004,.003))*3.)); a*=.6+.8*gr; if(vP.x>9000.){a=vC*vC*(.75+.5*fbm2(vP.zy*.004));}
        float w=0.; ${GLOBES.map((g) => `{vec3 q=vec3(${g.x.toFixed(1)},${(SHELF_Y[g.s] + g.r + 170).toFixed(1)},${SHELF_Z.toFixed(1)})-vP;w+=${(g.r * g.r * .22).toFixed(1)}/(dot(q,q)+90000.);}`).join('')}
        float jar=1.; if(vP.y<-90.){ float r=length(vP.xz); a*=1.; jar=smoothstep(940.,1500.,r); }
        vec3 n=room(a,N,.25,min(w,1.6)*.8); if(vP.y<-90.) n+=a*vec3(.10,.9,.75)*uGlow*.25*exp(-max(length(vP.xz)-960.,0.)*.004);
        // by day only a pale line survives the glare: it reads as a ring
        float edge=step(${(SHELF_Z + 1100).toFixed(1)},vP.z)*step(vP.z,${(SHELF_Z + 1300).toFixed(1)})*step(abs(vP.y-3290.),32.); vec3 day=mix(skyBase(d),dayVeil(d,1.,.42),edge); gl_FragColor=vec4(mix(n,day,uDay),1.);}`)); S.add(furn);
    // 3. the sky outside the window
    const win = new THREE.Mesh(new THREE.PlaneGeometry(7000, 9500), mat(VW.replace('attribute vec3 color;', '').replace('vC=color;', 'vC=vec3(1.);'), `varying vec3 vP,vN,vC;varying vec2 vUv;void main(){vec3 d=normalize(vP-uCamW);float m=windowMask(vP.zy);vec3 c=mix(vec3(.004,.005,.007),nightOut(d),m);gl_FragColor=vec4(mix(c,skyBase(d),uDay),1.);}`)); win.rotation.y = -Math.PI / 2; win.position.set(10350, 4900, -2300); S.add(win);
    // 4. the other worlds
    this.globes = [];
    GLOBES.forEach((G, i) => {
      const g = new THREE.Group(); g.position.set(G.x, SHELF_Y[G.s] + G.r + 170, SHELF_Z); S.add(g);
      const land = new THREE.Mesh(globeLand(G, i), mat(VW, LITE + `uniform vec3 uGl;uniform vec4 uGc;void main(){ vec3 d=normalize(vP-uCamW);vec3 N=normalize(vN);vec3 a=vC*vC; vec3 q=(vP-uGc.xyz)/uGc.w; vec3 c; if(uDay<.98){ vec3 k=normalize(vec3(-.45,.80,.40));
        if(q.y>-.36&&N.y>.02){ vec2 p=q.xz*9.; float e=.10; float h0=fbm2(p*2.3)+.4*fbm2(p*7.1),hx=fbm2((p+vec2(e,0.))*2.3)+.4*fbm2((p+vec2(e,0.))*7.1),hz=fbm2((p+vec2(0.,e))*2.3)+.4*fbm2((p+vec2(0.,e))*7.1); float sea=vUv.x; vec3 M=normalize(N+vec3(h0-hx,0.,h0-hz)*3.2*(1.-sea)); float st=smoothstep(.55,.9,M.y); a*=mix(vec3(.50,.42,.38),vec3(1.),st)*(.55+.75*h0); float l=pow(sat(dot(M,k)),1.3); float ao=smoothstep(-.34,-.05,q.y)*.65+.35; c=a*uGl*(l*1.55+.05+.10*sat(M.y))*ao; if(sea>.5){ vec3 r=reflect(d,vec3(0.,1.,0.)); c=mix(a*uGl*.22,uGl*.16*(.4+pow(sat(dot(normalize(r),k)),6.)*3.),.35+.5*pow(1.-sat(dot(-d,vec3(0.,1.,0.))),4.)); } float sp=step(.986,h21(floor(p*7.)))*(1.-sea)*smoothstep(.10,-.10,q.y); c+=uGl*sp*.9*smoothstep(.5,.1,length(fract(p*7.)-.5)); }
        else { float an=atan(q.z,q.x); float b=q.y*46.+2.4*fbm2(vec2(an*5.,q.y*9.)); float ly=vn(vec2(floor(b)*3.1,1.)); float peb=smoothstep(.62,.75,vn(vec2(an*34.,q.y*60.))); a=mix(vec3(.035,.022,.016),vec3(.20,.115,.06),ly)*(.7+.6*vn(vec2(an*60.,q.y*120.)))+peb*vec3(.10,.09,.08); float rt=pow(1.-abs(vn(vec2(an*16.+q.y*5.,q.y*4.))*2.-1.),16.)*smoothstep(-.8,-.32,q.y); a+=rt*uGl*.08; c=a*(.55+1.7*exp(-abs(q.y+.33)*9.)*uGl); }
        c+=room(a,N,.0,0.)*.5; } else c=a; float sh=sat(dot(N,normalize(LAMP-vP))); vec3 day=dayVeil(d,sh,.22); gl_FragColor=vec4(mix(c,day,uDay),1.);}`, {})); land.material.uniforms = { ...this.u, uGl: { value: new THREE.Color(G.glow) }, uGc: { value: new THREE.Vector4(G.x, SHELF_Y[G.s] + G.r + 170, SHELF_Z, G.r) } }; g.add(land);
      const st = new THREE.Mesh(stand(G.r), mat(VW, LITE + `void main(){vec3 d=normalize(vP-uCamW);vec3 N=normalize(vN);vec3 a=vC*vC;vec3 V=-d;vec3 r=reflect(-V,N);float br=vn(vec2(vP.y*.09,atan(N.z,N.x)*3.)); vec3 c=room(a,N,1.6,.10)*(.7+.4*br)+a*vec3(.55,.75,1.2)*(pow(sat(dot(r,normalize(vec3(.9,.35,.2)))),12.)*1.6+pow(sat(dot(r,normalize(vec3(.9,.1,.5)))),40.)*2.)+a*vec3(1.,.62,.3)*(pow(sat(r.y),3.)*.55+pow(1.-abs(r.y),8.)*.12); c+=a*pow(1.-sat(dot(N,V)),4.)*vec3(.5,.6,.9); float sh=sat(dot(N,normalize(LAMP-vP))); float ringD=smoothstep(.02,.04,vUv.x); gl_FragColor=vec4(mix(c,mix(skyBase(d),dayVeil(d,sh+.35,.5),step(1.5,vUv.x)),uDay),1.);}`)); g.add(st);
      const gl = new THREE.Mesh(new THREE.SphereGeometry(G.r, 64, 40), mat(VW.replace('attribute vec3 color;', '').replace('vC=color;', 'vC=vec3(1.);'), `varying vec3 vP,vN,vC;varying vec2 vUv;void main(){ vec3 d=normalize(vP-uCamW);vec3 N=normalize(vN);float f=pow(1.-sat(dot(-d,N)),2.6); vec3 r=reflect(d,N); float t=(9400.-vP.x)/max(r.x,1e-3); vec3 q=vP+r*t; float w=r.x>0.?windowMask(q.zy):0.; vec3 n=vec3(.10,.15,.24)*f+vec3(.75,.95,1.4)*w*(.25+f)+vec3(.02,.03,.05); float an=sat(f*.55+w*.5+.03);
          vec3 L=normalize(LAMP-vP); float sh=sat(dot(N,L)); vec3 sk=skyBase(d); float bn=fbm2(vec2(N.y*7.+fbm2(N.xy*3.)*1.1,N.x*.8+float(${i}))); float sp=fbm2(N.xy*6.+${i}.); vec3 tn=${['vec3(1.10,.94,.80)','vec3(1.2,.84,.66)','vec3(.86,1.0,1.10)','vec3(1.02,1.08,.84)','vec3(1.08,.86,1.05)'][i%5]}; vec3 day=sk*(.80+.62*sh*mix(1.,tn.g,.5)*(.72+.56*bn))*mix(vec3(1.),tn,.55*sh)+vec3(.16,.11,.06)*sh*sh*(.5+sp)+f*sk*.10*sh; float ad=.93; gl_FragColor=vec4(mix(n,day,uDay),mix(an,ad,uDay)); }`, { transparent: true, depthWrite: false })); gl.renderOrder = 5; g.add(gl);
      this.globes.push(g);
    });
    // a blinking light in the nearest world: somebody else is out there
    { const g = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), mat(`varying vec2 vUv;void main(){vUv=uv;vec4 p=viewMatrix*modelMatrix*vec4(0.,0.,0.,1.);p.xy+=position.xy;gl_Position=projectionMatrix*p;}`, `varying vec2 vUv;void main(){float r=length(vUv-.5)*2.;float b=.35+.65*step(.35,fract(uTime*.31))*step(fract(uTime*2.2),.5);gl_FragColor=vec4(vec3(.25,1.,.85)*(exp(-r*r*18.)*7.+exp(-r*r*3.)*.5)*b*(1.-uDay),0.);}`, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); g.position.set(GLOBES[0].x + 210, SHELF_Y[0] + 1150 - 80, SHELF_Z + 900); g.renderOrder = 6; S.add(g); }
    // 5. the lamp
    { const p = []; const L = new THREE.LatheGeometry([[250, 0], [330, 30], [420, 180], [430, 260], [300, 560], [210, 700], [170, 900], [60, 940], [0, 940]].map(a => new THREE.Vector2(...a)), 48); tint(L, '#2f5a4e'); p.push(L); const rim = new THREE.TorusGeometry(330, 22, 12, 60); rim.rotateX(Math.PI / 2); rim.translate(0, 20, 0); tint(rim, brass); p.push(rim);
      const lampM = new THREE.Mesh(merge(p), mat(VW, LITE + `void main(){vec3 d=normalize(vP-uCamW);vec3 N=normalize(vN);vec3 c=room(vC*vC,N,1.2,.0);gl_FragColor=vec4(mix(c,skyBase(d),uDay),1.);}`, { side: THREE.DoubleSide })); lampM.position.copy(LAMP); lampM.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), SUN_DIR); S.add(lampM); this.lamp = lampM;
      const q = []; const a = LAMP.clone().addScaledVector(SUN_DIR, 860), b = new THREE.Vector3(-6200, 6300, -4100), c = new THREE.Vector3(-7300, -100, -2700); for (const [s, e] of [[a, b], [b, c]]) for (const o of [-110, 110]) { const g = new THREE.CylinderGeometry(48, 48, s.distanceTo(e), 16); g.translate(0, s.distanceTo(e) / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), e.clone().sub(s).normalize())); g.translate(s.x + o, s.y, s.z); tint(g, brass); q.push(g); } for (const s of [a, b]) { const g = new THREE.SphereGeometry(230, 32, 20); g.translate(s.x, s.y, s.z); tint(g, brass); q.push(g); } { const g = new THREE.CylinderGeometry(900, 1100, 260, 48); g.translate(c.x, 10, c.z); tint(g, '#2f5a4e'); q.push(g); }
      S.add(new THREE.Mesh(merge(q), lampM.material)); }
    // 6. sun, thin cloud, and the marks on the glass
    this.over = new THREE.Mesh(sky.geometry, mat(VD, `varying vec3 vD;
      void main(){ vec3 d=normalize(vD); vec3 s=normalize(LAMP-vec3(0.)); vec3 toL=normalize(LAMP-uCamW); float a=acos(clamp(dot(d,toL),-1.,1.)); float ember=uGlint;
        vec3 disc=vec3(0.); float in_=1.-smoothstep(.0385,.0400,a); float ring=.86+.14*smoothstep(.3,1.,abs(sin(a*330.))); 
        vec3 day=vec3(1.,.86,.62)*in_*34.*ring+vec3(1.,.72,.42)*(exp(-a*22.)*1.6+exp(-a*7.)*.35); 
        vec3 c=day*uDay*1.0; c+=vec3(1.,.28,.06)*ember*(in_*2.4*smoothstep(.0,.03,a)*.6+in_*exp(-pow((a-.018)*260.,2.))*5.+exp(-a*30.)*.35); float al=max(in_*uDay,0.);
        // cirrus; one patch of it curls like nothing in weather
        vec2 p=d.xz/(max(d.y,0.)+.30); float up=smoothstep(.03,.22,d.y);
        float ci=smoothstep(.40,.90,fbm2(p*vec2(1.5,3.6)+vec2(uTime*.0012,3.)+fbm2(p*2.)*1.4)); ci*=.55+.45*vn(p*vec2(9.,30.));
        vec2 q=(p-vec2(.34,-.98)); q=mat2(.86,.51,-.51,.86)*q; float el=length(q*vec2(1.6,1.)+vec2(.05*sin(q.y*9.),0.)); float ww=fbm2(q*3.4+2.); float an=atan(q.y,q.x*1.6); float fk=vn(q*13.)+.5*vn(q*27.+4.);
        float whorl=sin(el*122.+ww*8.+an+fk*2.6+(fbm2(q*13.)-.5)*3.*uDay); float fm=smoothstep(.60,.34,el+(ww-.45)*.42)*smoothstep(.24,.62,fbm2(q*4.+4.)+.10*(1.-uDay)); float pr=.25+.9*fbm2(q*vec2(9.,5.)+11.);
        float fpDay=smoothstep(-.9,1.1,whorl)*fm*(.35+.9*fbm2(q*vec2(22.,9.))); float fpN=smoothstep(-.1,.75,whorl)*fm*pr*pr*1.5*smoothstep(.16,.34,vn(q*62.));
        vec3 hz=skyBase(d); vec3 cl=mix(vec3(1.12,.92,.78),vec3(1.5,1.05,.62),pow(max(dot(d,s),0.),5.)); float cd=(ci*.50+fpDay*.20)*up*uDay;
        c=mix(c+hz*0.,c,1.); vec3 outc=c; float A=al; outc=outc+cl*cd*.62; A=max(A,cd*.62);
        // night: the dome is only glass, and glass reflects
        if(uDay<.98){ vec3 C=vec3(0.,-60.,0.); vec3 o=uCamW-C; float b=dot(o,d),cc=dot(o,o)-${(GLASS_R * GLASS_R).toFixed(1)}; float t=-b+sqrt(max(b*b-cc,0.)); vec3 P=uCamW+d*t; vec3 N=-normalize(P-C); vec3 r=reflect(d,N); float F=.05+.95*pow(1.-sat(dot(-d,N)),5.); float g=0.; if(r.x>0.){ vec3 h=P+r*((9400.-P.x)/max(r.x,1e-3)); g=windowMask(h.zy);} if(d.x>0.){ }
          vec3 rf=vec3(.55,.75,1.15)*g*(.10+F*.9); float smear=fbm2(p*vec2(5.,2.)+7.); float lit=pow(sat(dot(r,normalize(vec3(.90,.36,-.22)))),3.);
          rf+=vec3(.30,.42,.62)*(fpN*.20+smoothstep(.62,.9,smear)*.05)*(.25+lit*1.4)*up; rf+=vec3(.05,.07,.10)*F*.6; outc+=rf*(1.-uDay); }
        gl_FragColor=vec4(outc,A); }`, { side: THREE.BackSide, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); this.over.renderOrder = 100; this.over.frustumCulled = false; S.add(this.over);
    // ---- image based light
    this.pm = new THREE.PMREMGenerator(renderer); this.envS = new THREE.Scene(); this.envM = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: U, vertexShader: `varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, fragmentShader: `${GLSL}varying vec3 vD;void main(){vec3 d=normalize(vD);vec3 c=skyCol(d);float g=smoothstep(.02,-.12,d.y);vec3 gr=mix(vec3(.006,.012,.018)+vec3(.01,.10,.085)*uGlow*.35,vec3(.40,.27,.20),uDay);c=mix(c,gr,g);c=mix(c*1.35+vec3(.012,.018,.03),c,uDay);gl_FragColor=vec4(c,1.);}` });
    this.envS.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), this.envM)); this.envDay = -1;
    this.cube = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.cubeCam = new THREE.CubeCamera(30, 60000, this.cube); this.cubeDirty = true;
  }
  /** light for ambient and reflections; cheap enough to redo as the lamp changes */
  /** same shape as the real thing, so shaders can be built before there is a sky to photograph */
  envStub() { const t = new THREE.Texture({ width: 768, height: 1024 }); t.mapping = THREE.CubeUVReflectionMapping; return t; }
  env(scene) { // three moods are enough: lamp on, lamp off, and lamp off with everything glowing
    const d = U.uDay.value, g = U.uGlow.value, k = d > .3 ? 'D' : 'N' + Math.round(g * 2); scene.environmentIntensity = 1.3 * (d > .3 ? d : 1); if (k === this.envKey) return; this.envKey = k; this.envs ||= {};
    if (!this.envs[k]) { U.uDay.value = k === 'D' ? 1 : 0; U.uGlow.value = k === 'D' ? 0 : +k[1] / 2; this.envs[k] = this.pm.fromScene(this.envS, .02, .1, 100); U.uDay.value = d; U.uGlow.value = g; } scene.environment = this.envs[k].texture; this.cubeDirty = true; }
  captureCube(at, extra) { this.u.uCamW.value.copy(at); this.cubeCam.position.copy(at); this.cubeCam.update(this.r, this.scene); this.cubeDirty = false; }
  update(cam) { this.cam.fov = cam.fov; this.cam.aspect = cam.aspect; this.cam.position.copy(cam.position); this.cam.quaternion.copy(cam.quaternion); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld(); this.u.uCamW.value.copy(cam.position); }
}

export function tint(g, c) { const col = new THREE.Color(c); col.convertLinearToSRGB(); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
export function merge(list) {
  let nv = 0; const L = list.map((g) => g.index ? g.toNonIndexed() : g); for (const g of L) nv += g.attributes.position.count;
  const out = new THREE.BufferGeometry(); const names = Object.keys(L[0].attributes).filter((k) => L.every((g) => g.attributes[k]));
  for (const k of names) { const s = L[0].attributes[k].itemSize, a = new Float32Array(nv * s); let o = 0; for (const g of L) { a.set(g.attributes[k].array.subarray(0, g.attributes.position.count * s), o); o += g.attributes.position.count * s; } out.setAttribute(k, new THREE.BufferAttribute(a, s)); }
  return out;
}
function globeLand(G, seed) {
  const n = 110, R = G.r * .985, y0 = -G.r * .30, rad = Math.sqrt(R * R - y0 * y0), pos = [], col = [], idx = [], uv = []; const P = G.pal.map((c) => new THREE.Color(c).convertLinearToSRGB());
  const h2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s); }, vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v; }, fb = (x, y) => { let a = .5, r = 0; for (let i = 0; i < 6; i++) { const q = vn(x, y); r += a * (i < 3 ? 1 - Math.abs(q * 2 - 1) : q); x = x * 2.03 + 1.7; y = y * 2.03 + 9.2; a *= .5; } return r; };
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n * 2; i++) { const r = (j / n) ** .8, a = i / (n * 2) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r; let h = fb(x * 2.6 + 5, z * 2.6 + 5); h = Math.max(0, (h - .38) / .5); h = h * h * 1.2; const sea = G.sea * .32; const wet = h < sea; const hh = wet ? sea : h; const e = Math.min(1, (1 - r) * 14); pos.push(x * rad, y0 + (hh * G.r * .40 - G.r * .05) * e, z * rad); const c = wet ? P[0].clone() : P[1].clone().lerp(P[2], Math.min(1, h * 1.4)).lerp(P[3], Math.max(0, Math.min(1, (h - .62) * 3))); const v = .75 + vn(x * 60, z * 60) * .5; col.push(c.r * v, c.g * v, c.b * v); uv.push(wet ? 1 : 0, 0); }
  const w = n * 2 + 1; for (let j = 0; j < n; j++) for (let i = 0; i < n * 2; i++) { const a = j * w + i; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  // the soil below, seen through the glass
  const b0 = pos.length / 3; for (let j = 0; j <= 14; j++) for (let i = 0; i <= 60; i++) { const t = j / 14, a = i / 60 * Math.PI * 2, y = y0 - t * (R + y0), rr = Math.sqrt(Math.max(0, R * R - y * y)); pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr); const k = .35 + .35 * vn(t * 9, i * .3); const c = P[1]; col.push(c.r * k, c.g * k * .9, c.b * k * .8); }
  for (let j = 0; j < 14; j++) for (let i = 0; i < 60; i++) { const a = b0 + j * 61 + i; idx.push(a, a + 1, a + 61, a + 1, a + 62, a + 61); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.concat(new Array(pos.length / 3 * 2 - uv.length).fill(0)), 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function stand(r) {
  const L = new THREE.LatheGeometry([[0, -r - 170], [r * .62, -r - 170], [r * .64, -r - 130], [r * .50, -r - 95], [r * .40, -r - 20], [r * .46, -r * .92], [r * .52, -r * .86], [r * .50, -r * .855]].map(a => new THREE.Vector2(...a)), 64); tint(L, '#c79a4a');
  const T = new THREE.TorusGeometry(r * 1.015, r * .022, 14, 90); T.rotateX(Math.PI / 2); T.translate(0, -r * .30, 0); const m = Math.sqrt(1 - .09); T.scale(m, 1, m); tint(T, '#c79a4a'); T.attributes.uv.array.fill(2); L.attributes.uv.array.fill(0);
  const p = [L, T]; for (let i = 0; i < 3; i++) { const g = new THREE.TorusGeometry(r * 1.02, r * .02, 10, 30, 1.05); g.rotateZ(-Math.PI / 2 - .02 + -.0); g.rotateY(i / 3 * Math.PI * 2 + .4); tint(g, '#c79a4a'); g.attributes.uv.array.fill(0); p.push(g); } return merge(p);
}
