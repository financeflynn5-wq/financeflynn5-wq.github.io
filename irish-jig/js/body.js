// Everything below the chin: dress bodice, sleeves, hands, legs, poodle socks and hard shoes.
import * as THREE from 'three';
import { smin, smax, ball, ell, cone, box, clamp, lerp, sstep, mesh, rng } from './sdf.js';
import { patch, skinMaterial, NOISE } from './materials.js';
import { J, weigh, skinned, mirrorX, torsoW, jointW } from './rig.js';
import { triquetra, rosette, strokeKnot, place, braid, cord, gem, canvasTex } from './knot.js';

// ---------- torso and sleeves ----------
const S0 = J.shoulder, AD = J.armDir;
const onArm = (s, dz = 0) => [S0[0] + AD[0] * s, S0[1] + AD[1] * s, S0[2] + dz];
const EL = onArm(J.upper), WR = onArm(J.upper + J.fore + 0.012);

export function torsoSDF(x, y, z) {
  const ax = Math.abs(x);
  let d = ell(ax, y, z, 0, 1.275, -0.006, 0.128, 0.165, 0.092);
  d = smin(d, ell(ax, y, z, 0.05, 1.345, -0.045, 0.085, 0.10, 0.052), 0.05);
  d = smin(d, ell(ax, y, z, 0, 1.11, -0.002, 0.103, 0.15, 0.076), 0.07);
  d = smin(d, ell(ax, y, z, 0, 0.965, -0.006, 0.148, 0.115, 0.098), 0.07);
  d = smin(d, ell(ax, y, z, 0.062, 0.925, -0.044, 0.078, 0.082, 0.070), 0.05);
  d = smin(d, ell(ax, y, z, 0.058, 1.272, 0.058, 0.060, 0.058, 0.044), 0.055);
  d = smin(d, cone(ax, y, z, 0, 1.445, -0.022, 0.138, 1.388, -0.016, 0.044, 0.035), 0.045);
  d = smin(d, cone(ax, y, z, 0, 1.43, -0.02, 0, 1.488, -0.014, 0.050, 0.0485), 0.03);
  let a = cone(ax, y, z, S0[0], S0[1], S0[2], EL[0], EL[1], EL[2], 0.040, 0.0325);
  a = smin(a, ell(ax, y, z, S0[0] + 0.006, S0[1] - 0.036, S0[2], 0.037, 0.060, 0.043), 0.03);
  const f = onArm(J.upper + 0.07);
  a = smin(a, cone(ax, y, z, EL[0], EL[1], EL[2], WR[0], WR[1], WR[2], 0.0335, 0.0255), 0.02);
  a = smin(a, ell(ax, y, z, f[0], f[1], f[2], 0.035, 0.075, 0.037), 0.025);
  d = smin(d, a, 0.035);
  // cuff and collar edges have real thickness
  const s = (ax - S0[0]) * AD[0] + (y - S0[1]) * AD[1];
  if (s > 0.40) { d -= 0.0035 * sstep(0.452, 0.458, s); d = smax(d, s - 0.536, 0.004); }
  if (y > 1.4 && ax < 0.09) { d -= 0.003 * sstep(1.462, 1.467, y); d = smax(d, y - 1.493 - z * 0.12, 0.005); }
  return d;
}

function torsoWeights(x, y, z) {
  const ax = Math.abs(x), q = x > 0 ? 'L' : 'R', s = (ax - S0[0]) * AD[0] + (y - S0[1]) * AD[1], r = Math.hypot(ax - S0[0] - AD[0] * s, y - S0[1] - AD[1] * s);
  const arm = sstep(-0.045, 0.055, s) * sstep(0.115, 0.165, ax) * (s > 0.09 ? 1 : 1 - sstep(0.055, 0.09, r));
  const e = jointW(s - J.upper, 0.04), w = torsoW(y).map(([b, v]) => [b, v * (1 - arm)]);
  const lo = e[2] + e[1] * 0.5, h = sstep(0.50, 0.53, s);
  w.push(['upper' + q, arm * (1 - lo)], ['fore' + q, arm * lo * (1 - h)], ['hand' + q, arm * lo * h]);
  return w;
}

function bodiceTexture() {
  // left half = front, right half = back; x -0.2..0.2 m, y 0.98..1.5 m
  const S = 2048, W = S * 2, H = Math.round((S * 0.52) / 0.4);
  return canvasTex(W, H, (g) => {
    const k = S / 0.4;
    for (const back of [0, 1]) {
      const X = (x) => back * S + (x + 0.2) * k, Y = (y) => (1.5 - y) * k;
      const at = (f, x, y, s, rot = 0, sy) => place(f, X(x), Y(y), s * k, rot, (sy || s) * k);
      // plastron outline, tapering to the waist
      const edge = (o, q) => { const p = []; for (let i = 0; i <= 40; i++) { const t = i / 40, y = lerp(1.435, 1.0, t); p.push([X(q * (o + lerp(0.095, 0.028, Math.pow(t, 0.85)) + 0.012 * Math.sin(t * 3.1))), Y(y)]); } return p; };
      for (const q of [-1, 1]) { cord(g, edge(0, q), 0.0052 * k); cord(g, edge(0.0085, q), 0.0028 * k); for (let i = 2; i < 40; i += 2) { const p = edge(0.016, q)[i]; gem(g, p[0], p[1], 0.0024 * k); } }
      // centre column of knots
      g.save(); g.beginPath(); { const a = edge(-0.004, -1), b = edge(-0.004, 1).reverse(); a.concat(b).forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); } g.clip();
      { const L = []; for (let i = -7; i <= 7; i++) for (const q of [-1, 1]) L.push({ t0: 0, t1: 1, n: 90, f: (t) => { const y = lerp(1.44, 0.99, t), a = i * 0.0145 + q * (Math.sin(y * 217 + i * Math.PI) * 0.0073); return [X(a), Y(y), Math.cos(y * 217) * q * (i % 2 ? 1 : -1)]; } }); strokeKnot(g, L, 0.0015 * k, { gap: 0.9 }); }
      g.restore();
      const disc = (x, y, r) => { g.fillStyle = '#000'; g.beginPath(); g.arc(X(x), Y(y), r * k, 0, 7); g.fill(); const p = []; for (let i = 0; i <= 60; i++) p.push([X(x + Math.cos(i / 9.549) * r), Y(y + Math.sin(i / 9.549) * r)]); cord(g, p, 0.0022 * k); for (let i = 0; i < 36; i++) gem(g, X(x + Math.cos(i / 5.73) * (r - 0.0033)), Y(y + Math.sin(i / 5.73) * (r - 0.0033)), 0.00115 * k); };
      disc(0, 1.352, 0.060); disc(0, 1.243, 0.0455); disc(0, 1.157, 0.0355); disc(0, 1.089, 0.0275); disc(0, 1.037, 0.0195);
      strokeKnot(g, [{ f: at(rosette(12, 5, 0.34), 0, 1.352, 0.052), n: 900 }], 0.0030 * k);
      strokeKnot(g, [{ f: at(triquetra, 0, 1.352, 0.0215) }], 0.0034 * k);
      strokeKnot(g, [{ f: at(rosette(10, 3, 0.36), 0, 1.243, 0.0385), n: 700 }], 0.0030 * k);
      strokeKnot(g, [{ f: at(rosette(8, 3, 0.40), 0, 1.157, 0.029), n: 600 }], 0.0027 * k);
      strokeKnot(g, [{ f: at(triquetra, 0, 1.087, 0.0205) }], 0.0033 * k);
      strokeKnot(g, [{ f: at(triquetra, 0, 1.0355, 0.0140) }], 0.0025 * k);
      for (const y of [1.352, 1.243, 1.157]) gem(g, X(0), Y(y), 0.0052 * k);
      for (const [x, y] of [[0.058, 1.296], [0.045, 1.199], [0.036, 1.121], [0.028, 1.063]]) for (const q of [-1, 1]) gem(g, X(q * x), Y(y), 0.0034 * k);
      // side scrolls
      for (const q of [-1, 1]) {
        // a climbing vine of interlaced loops from hip to shoulder
        const V = []; for (const ph of [0, Math.PI]) V.push({ t0: 0, t1: 1, n: 420, f: (t) => { const y = lerp(1.03, 1.40, t), c = lerp(0.070, 0.136, Math.pow(t, 0.8)) - 0.012 * Math.sin(t * 3.1), am = lerp(0.008, 0.0165, t), a = t * 34 + ph; return [X(q * (c + Math.sin(a) * am)), Y(y), Math.cos(a)]; } });
        strokeKnot(g, V, 0.0030 * k);
        for (let i = 0; i < 11; i++) { const t = (i + 0.5) * Math.PI / 34 , c = lerp(0.070, 0.136, Math.pow(t, 0.8)) - 0.012 * Math.sin(t * 3.1); gem(g, X(q * c), Y(lerp(1.03, 1.40, t)), lerp(0.0022, 0.0040, t) * k); }
      }
    }
  });
}
function cuffTexture() {
  return canvasTex(1024, 512, (g, w, h) => {
    braid(g, 0, w, h * 0.5, h * 0.20, 4, h * 0.072, 3);
    for (const y of [0.1, 0.9]) cord(g, [[0, h * y], [w, h * y]], h * 0.085);
    for (let i = 0; i < 24; i++) for (const y of [0.2, 0.8]) gem(g, ((i + 0.5) * w) / 24, h * y, h * 0.022);
  }, true);
}
export function skirtTexture() {
  // one of eight panels, waist at the top
  return canvasTex(1024, 1536, (g, w, h) => {
    braid(g, 0, w, h * 0.895, h * 0.034, 3, h * 0.0135, 4);
    for (const [y, t] of [[0.838, 0.011], [0.952, 0.011], [0.978, 0.02]]) cord(g, [[-9, h * y], [w + 9, h * y]], h * t);
    for (let i = 0; i < 20; i++) gem(g, ((i + 0.5) * w) / 20, h * 0.965, h * 0.0034);
    for (let i = 0; i < 16; i++) gem(g, ((i + 0.5) * w) / 16, h * 0.822, h * 0.004);
    strokeKnot(g, [{ f: place(rosette(10, 3, 0.40), w / 2, h * 0.655, w * 0.27) }], w * 0.024);
    strokeKnot(g, [{ f: place(triquetra, w / 2, h * 0.655, w * 0.115) }], w * 0.019);
    strokeKnot(g, [{ f: place(rosette(6, 2, 0.45), w / 2, h * 0.415, w * 0.135) }], w * 0.020);
    strokeKnot(g, [{ f: place(triquetra, w / 2, h * 0.27, w * 0.085) }], w * 0.016);
    gem(g, w / 2, h * 0.415, w * 0.026);
    for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283; gem(g, w / 2 + Math.cos(a) * w * 0.33, h * 0.655 + Math.sin(a) * w * 0.33, w * 0.0085); }
    for (const q of [0, 1]) for (const [dx, t] of [[0.03, 0.022], [0.062, 0.010]]) cord(g, [[q ? w * (1 - dx) : w * dx, 0], [q ? w * (1 - dx) : w * dx, h * 0.83]], w * t);
    for (const q of [-1, 1]) for (let i = 0; i < 9; i++) gem(g, w / 2 + q * w * 0.40, h * (0.1 + i * 0.075), w * 0.009);
  }, true);
}

// Embroidery on velvet: `K` holds (thread, height, crystal)
export const EMB_PARS = /* glsl */`
vec3 K;float gemS;
vec3 gold(float h){return mix(vec3(.42,.20,.045),vec3(1.,.70,.27),h);}`;
export const EMB_APPLY = (vp = 'vB', bump = '.0011') => /* glsl */`
{ float th=smoothstep(.25,.6,K.r)*(1.-smoothstep(.2,.5,K.b)),gm=smoothstep(.25,.55,K.b);
  float tw=.5+.5*sin(dot(${vp},vec3(1.,1.,.3))*5200.);
  diffuseColor.rgb=mix(diffuseColor.rgb,gold(K.g)*(.85+.15*tw),th);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.93,.95),gm);
  metalnessFactor=mix(metalnessFactor,.88,th);metalnessFactor=mix(metalnessFactor,.25,gm);
  roughnessFactor=mix(roughnessFactor,.36+.12*tw,th);roughnessFactor=mix(roughnessFactor,.07,gm);
  normal=bumpN(normal,-vViewPosition,K.g*(.6+K.r*.4),${bump});
  gemS=gm; }`;
// tiny facets: each crystal flashes at its own angles
export const GEM_SPARK = (vp = 'vB') => /* glsl */`
{ vec3 c=floor(${vp}*260.);vec3 r=vec3(h31(c),h31(c+7.3),h31(c+3.1))*2.-1.;
  vec3 v=normalize(vViewPosition);vec3 fn=normalize(normal+r*.55);
  float s=pow(saturate(dot(reflect(-v,fn),normalize(vec3(.35,.8,.45)))),40.)+pow(saturate(dot(reflect(-v,fn),normalize(vec3(-.6,.5,.5)))),50.);
  outgoingLight+=gemS*s*vec3(1.,.96,.9)*3.2; }`;

function dressMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0, sheen: 1, sheenRoughness: 0.42, sheenColor: new THREE.Color(0.02, 0.30, 0.15), envMapIntensity: 0.8 });
  return patch(m, {
    uniforms: { bod: { value: bodiceTexture() }, cuf: { value: cuffTexture() } },
    vPars: 'attribute float aoBake;varying float vAO;varying vec3 vB;varying vec3 vBN;', vNormal: 'vBN=objectNormal;', vBegin: 'vAO=aoBake;vB=position;',
    fPars: 'uniform sampler2D bod,cuf;varying float vAO;varying vec3 vB;varying vec3 vBN;' + NOISE + EMB_PARS,
    fColor: /* glsl */`
      float ax=abs(vB.x);vec2 pa=vec2(ax-${S0[0]},vB.y-${S0[1]});float s=dot(pa,vec2(${AD[0]},${AD[1]}));
      float arm=smoothstep(.142,.160,ax);
      vec2 c=vec2((vB.x+.2)/.8,(vB.y-.98)/.52);c.x+=vBN.z<0.?.5:0.;
      vec3 kb=texture2D(bod,c).rgb*smoothstep(.12,.35,abs(vBN.z))*step(.98,vB.y);
      float ang=atan(vB.z-(${S0[2]}),dot(pa,vec2(${-AD[1]},${AD[0]})));
      vec3 kc=textureLod(cuf,vec2(ang/3.14159,(s-.452)/.078),log2(max(1.,length(fwidth(vB))*3000.))).rgb*step(.452,s)*step(s,.530);
      // a slim gold line running down each sleeve, and a braided collar
      float ln=smoothstep(.0032,.0016,abs(vB.z-(${S0[2]})-.012))+smoothstep(.0032,.0016,abs(vB.z-(${S0[2]})+.012));
      vec3 kl=vec3(ln)*vec3(1.,.9,0.)*step(.04,s)*step(s,.45)*step(0.,dot(pa,vec2(${-AD[1]},${AD[0]})));
      vec3 kn=textureLod(cuf,vec2(atan(vB.x,vB.z+.014)/3.14159,(vB.y-vB.z*.12-1.4625)/.031),log2(max(1.,length(fwidth(vB))*3000.))).rgb*step(1.4625,vB.y-vB.z*.12)*step(vB.y-vB.z*.12,1.4935)*(1.-arm);
      K=mix(kb,max(kc,kl),arm)+kn;
      vec3 vel=vec3(.004,.090,.046)*(.8+.4*n3(vB*vec3(900.,900.,900.)));
      vel*=.82+.36*fbm3(vB*38.);
      float pt=clamp((1.435-vB.y)/.435,0.,1.),pe=mix(.095,.028,pow(pt,.85))+.012*sin(pt*3.1);
      float pl=smoothstep(pe+.0005,pe-.0005,ax)*step(vB.y,1.436)*step(.995,vB.y);
      vel=mix(vel,vec3(.006,.013,.011),pl*(1.-arm));
      // side panels a shade deeper, with the shorts below the seam
      vel*=mix(.55,1.,smoothstep(.97,1.0,vB.y));
      diffuseColor.rgb=vel*mix(.35,1.,vAO);`,
    fNormal: EMB_APPLY('vB', '.0011'),
    fEnd: 'outgoingLight*=mix(.5,1.,vAO);' + GEM_SPARK('vB'),
  });
}

// ---------- hands ----------
// Soft closed fists, wrist at the origin, fingers down -y, palm toward -x (the thigh). Centimetres.
function handSDF(x, y, z) {
  let d = ell(x, y, z, 0.05, -4.6, 0.1, 1.45, 4.3, 3.6);
  d = smin(d, cone(x, y, z, 0, 1.4, 0, 0, -2, 0.1, 2.05, 1.9), 1.6);
  d = smin(d, ell(x, y, z, -0.7, -3.6, 2.2, 1.35, 2.5, 1.5), 0.9);
  const F = [[2.85, 0.86, 0.0], [0.98, 0.9, -0.35], [-0.86, 0.87, -0.2], [-2.55, 0.76, 0.35]];
  let f = 1e3;
  for (const [fz, r, dy] of F) {
    const k = [0.55, -7.9 + dy, fz], a = [-0.55, -10.9 + dy, fz * 0.93], b = [-2.95, -11.25 + dy, fz * 0.88], c = [-3.55, -9.35 + dy, fz * 0.86];
    let q = cone(x, y, z, ...k, ...a, r * 1.02, r * 0.93);
    q = smin(q, cone(x, y, z, ...a, ...b, r * 0.93, r * 0.85), 0.3);
    q = smin(q, cone(x, y, z, ...b, ...c, r * 0.85, r * 0.72), 0.3);
    f = smin(f, q, 0.16);
  }
  d = smin(d, f, 0.75);
  let t = cone(x, y, z, -0.6, -2.6, 2.9, -1.35, -5.9, 4.15, 1.15, 0.92);
  t = smin(t, cone(x, y, z, -1.35, -5.9, 4.15, -2.5, -8.5, 3.75, 0.92, 0.72), 0.35);
  return smin(d, t, 0.5);
}

// ---------- legs ----------
export function legSDF(x, y, z) {
  // left leg about its own axis; +x is the outside of the leg
  let d = cone(x, y, z, 0.0, 0.93, -0.004, 0, 0.52, 0.002, 0.076, 0.049);
  d = smin(d, ell(x, y, z, 0.010, 0.735, 0.022, 0.054, 0.165, 0.052), 0.03);
  d = smin(d, ell(x, y, z, 0.030, 0.690, 0.014, 0.034, 0.13, 0.044), 0.025);
  d = smin(d, ell(x, y, z, -0.018, 0.605, 0.020, 0.027, 0.070, 0.030), 0.03);
  d = smin(d, ell(x, y, z, 0.0, 0.72, -0.030, 0.050, 0.15, 0.046), 0.03);
  d = smin(d, ell(x, y, z, 0.0, 0.505, 0.022, 0.030, 0.042, 0.025), 0.03);
  d = smin(d, cone(x, y, z, 0, 0.50, 0.002, 0, 0.09, 0.0, 0.0455, 0.0265), 0.03);
  d = smin(d, ell(x, y, z, -0.014, 0.375, -0.026, 0.031, 0.105, 0.034), 0.03);
  d = smin(d, ell(x, y, z, 0.014, 0.385, -0.024, 0.029, 0.100, 0.032), 0.03);
  d = smin(d, cone(x, y, z, 0.006, 0.46, 0.022, 0, 0.15, 0.014, 0.022, 0.016), 0.02);
  d = smin(d, cone(x, y, z, 0, 0.26, -0.026, 0, 0.09, -0.024, 0.015, 0.011), 0.02);
  // foot inside the shoe
  d = smin(d, cone(x, y, z, 0, 0.063, -0.004, -0.004, 0.036, 0.085, 0.0232, 0.0208), 0.022);
  d = smin(d, ell(x, y, z, 0, 0.055, -0.022, 0.024, 0.036, 0.030), 0.015);
  // poodle sock with a rolled cuff
  const top = 0.292;
  d -= 0.0045 * sstep(top + 0.004, top - 0.002, y);
  d -= 0.0035 * Math.exp(-Math.pow((y - top + 0.012) / 0.009, 2));
  return d;
}
function legWeights(q) {
  return (x, y) => {
    const h = jointW(0.95 - y, 0.09), k = jointW(0.50 - y, 0.062), f = sstep(0.115, 0.075, y);
    return [['hips', h[0] * 0.9], ['hipMid' + q, h[1]], ['thigh' + q, Math.max(0, h[2] + h[0] * 0.1) * k[0]], ['kneeMid' + q, k[1]], ['shin' + q, k[2] * (1 - f)], ['foot' + q, f]];
  };
}
function legMaterial() {
  return skinMaterial({
    scale: '100.', pore: '.000012',
    fPars: `
      float pop(vec3 b,out vec2 id){float a=atan(b.x-sign(b.x)*.09,b.z);vec2 q=vec2(a*13./6.28318*2.,b.y*118.);q.x+=.5*mod(floor(q.y),2.);id=floor(q);vec2 f=fract(q)-.5;return max(0.,1.-dot(f,f)*4.);}
      float sock,shorts,pp;`,
    fColor: `
      sock=smoothstep(.2945,.2925,vB.y);shorts=smoothstep(.812,.814,vB.y);vec2 pid;pp=pop(vB,pid);
      skin=mix(skin,skin*vec3(1.05,.80,.72),smoothstep(.045,.0,abs(vB.y-.505))*step(0.,vB.z)*.6);
      skinW=1.-max(sock,shorts);skin=mix(skin,vec3(.93,.95,.97)*(.80+.24*mix(.55,pp,smoothstep(.0045,.0015,length(fwidth(vB))))),sock);
      skin=mix(skin,vec3(.006,.085,.048),shorts);`,
    fRough: 'roughnessFactor=mix(roughnessFactor,.92,max(sock,shorts));',
    fNormal: 'normal=bumpN(normal,-vViewPosition,pp*sock,.0016*smoothstep(.0045,.0012,length(fwidth(vB))));',
    fEnd: '',
  });
}

// ---------- hard shoes ----------
// Foot space in metres: ankle on the y axis, toe toward +z, sole at y = 0.
export function shoeSDF(x, y, z) {
  const bend = 0.010 * sstep(0.02, 0.10, z); // the last curves inward a touch
  const u = x + bend;
  let d = ell(u, y, z, 0, 0.052, -0.026, 0.031, 0.044, 0.038);
  d = smin(d, cone(u, y, z, 0, 0.062, -0.004, 0, 0.036, 0.085, 0.030, 0.027), 0.02);
  d = smin(d, ell(u, y, z, 0.002, 0.028, 0.122, 0.040, 0.023, 0.062), 0.022);
  d = smin(d, ell(u, y, z, 0, 0.024, 0.06, 0.030, 0.018, 0.075), 0.02);
  d = smax(d, y - (0.068 + 0.012 * sstep(0.0, -0.05, z) - 0.030 * sstep(0.012, 0.066, z) + (z > 0.066 ? 0.02 : 0)), 0.004); // topline
  d = smax(d, 0.0135 - y, 0.003);
  // sole welt, then the fibreglass toe and heel blocks
  const half = 0.0245 + 0.0145 * sstep(0.02, 0.115, z);
  const plan = smax(Math.abs(u) - half, Math.abs(z - 0.0605) - 0.1245, z > 0.06 ? 0.075 : 0.05) * 0.92;
  const slab = (lo, hi, r) => { const a = plan + r, b = Math.abs(y - (lo + hi) / 2) - (hi - lo) / 2 + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r; };
  d = smin(d, slab(0.0115, 0.0165, 0.002) - 0.0014, 0.002);
  const tip = smax(slab(0.0, 0.0125, 0.003), 0.092 - z, 0.003), heel = smax(slab(0.0, 0.0125, 0.003), z + 0.006, 0.003);
  d = Math.min(d, tip, heel);
  // strap across the instep
  const sy = 0.0655 - (z - 0.02) * 0.36, st = Math.max(Math.abs(z - 0.034) - 0.0085, 0);
  const shell = cone(u, y, z, 0, 0.062, -0.004, 0, 0.036, 0.085, 0.0368, 0.0345);
  d = Math.min(d, smax(shell, Math.abs(z - 0.050 + (y - 0.05) * 0.30) - 0.0085, 0.0025));
  return d;
}
function shoeMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.22, envMapIntensity: 1.5 });
  return patch(m, {
    vPars: 'attribute float aoBake;attribute vec3 foot;varying float vAO;varying vec3 vB;', vBegin: 'vAO=aoBake;vB=foot;',
    fPars: 'varying float vAO;varying vec3 vB;' + NOISE,
    fColor: `
      float blk=smoothstep(.0125,.0118,vB.y),welt=smoothstep(.0118,.0125,vB.y)*smoothstep(.0182,.0172,vB.y);
      vec3 le=vec3(.017,.016,.017)*(.8+.5*fbm3(vB*420.));
      diffuseColor.rgb=mix(le,vec3(.030,.029,.028),blk);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.040,.028),welt);
      diffuseColor.rgb*=mix(.4,1.,vAO);`,
    fRough: 'roughnessFactor=mix(.30+.16*fbm3(vB*160.),.42,blk);',
    fNormal: 'normal=bumpN(normal,-vViewPosition,fbm3(vB*700.)*(1.-blk),.00022);',
  });
}

export function buildBody(rig, q = 1) {
  const out = {};
  const T = mesh(torsoSDF, [-0.42, 0.835, -0.16, 0.42, 1.51, 0.16], 0.0056 / q, { aoRadius: 0.07 });
  weigh(T, torsoWeights); out.torso = skinned(T, dressMaterial(), rig);

  const legAO = (x, y, z) => Math.min(legSDF(x, y, z), 0.45 + 0 * z);
  const Lg = mesh(legSDF, [-0.10, 0.0, -0.10, 0.10, 1.02, 0.13], 0.0050 / q, { aoRadius: 0.05, ao: legAO });
  { const p = Lg.attributes.position, a = Lg.attributes.aoBake; for (let i = 0; i < p.count; i++) { a.setX(i, a.getX(i) * lerp(1, 0.55, sstep(0.66, 0.84, p.getY(i)))); p.setX(i, p.getX(i) + 0.09); } }
  const Sh = mesh(shoeSDF, [-0.052, -0.006, -0.075, 0.052, 0.092, 0.198], 0.0021 / q, { aoRadius: 0.02, eps: 0.0007 });
  { const p = Sh.attributes.position; Sh.setAttribute('foot', p.clone()); for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + 0.09); }
  const Hd = mesh(handSDF, [-5, -13.5, -4.6, 3, 3.2, 6], 0.17 / q, { aoRadius: 2, eps: 0.05 });
  const lm = legMaterial(), sm = shoeMaterial(), hm = skinMaterial({ scale: '100.', pore: '.000010', fColor: 'skin*=vec3(1.,.94,.90);' });
  { // hand to metres, rolled into the bind-pose arm direction
    const M = new THREE.Matrix4().makeRotationZ(J.A).scale(new THREE.Vector3(0.0092, 0.0092, 0.0092)); M.setPosition(...onArm(J.upper + J.fore));
    Hd.applyMatrix4(M); const n = Hd.attributes.normal; for (let i = 0; i < n.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(n, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  }
  for (const s of ['L', 'R']) {
    const mir = (g) => (s === 'L' ? g : mirrorX(g));
    const l = mir(Lg.clone()); weigh(l, legWeights(s)); out['leg' + s] = skinned(l, lm, rig);
    const f = mir(Sh.clone()); const ft = f.attributes.foot; const ga = ft.array;
    let vi = 0; weigh(f, () => { const z = ga[vi++ * 3 + 2], t = sstep(0.088, 0.128, z); return [['foot' + s, 1 - t], ['toe' + s, t]]; });
    out['shoe' + s] = skinned(f, sm, rig);
    const h = mir(Hd.clone()); weigh(h, () => [['hand' + s, 1]]); out['hand' + s] = skinned(h, hm, rig);
  }
  // silver buckles
  const bk = new THREE.Group(), silver = new THREE.MeshStandardMaterial({ color: 0xdfe5ea, metalness: 1, roughness: 0.18, envMapIntensity: 1.6 });
  const shp = new THREE.Shape(); shp.moveTo(-0.0115, -0.0095); shp.lineTo(0.0115, -0.0095); shp.lineTo(0.0115, 0.0095); shp.lineTo(-0.0115, 0.0095); shp.closePath();
  const hole = new THREE.Path(); hole.moveTo(-0.0078, -0.0062); hole.lineTo(-0.0078, 0.0062); hole.lineTo(0.0078, 0.0062); hole.lineTo(0.0078, -0.0062); hole.closePath(); shp.holes.push(hole);
  const eg = new THREE.ExtrudeGeometry(shp, { depth: 0.0016, bevelEnabled: true, bevelSize: 0.0011, bevelThickness: 0.0011, bevelSegments: 3 });
  for (const s of ['L', 'R']) { const b = new THREE.Mesh(eg, silver); b.castShadow = true; out['buckle' + s] = b; }
  return out;
}
