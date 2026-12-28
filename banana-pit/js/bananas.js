// Banana rendering. Geometry comes from four photo-scanned bananas resampled to a (length, angle) grid,
// so every level of detail, the peel strips, the flesh and the squish lattice share one parameterisation.
import * as THREE from 'three/webgpu';
import * as T from 'three/tsl';
import { LODS } from './sim.js';
const { Fn, storage, instanceIndex, uniform, uniformArray, attribute, varyingProperty, vec2, vec3, vec4, float, int, uint, texture, mix, smoothstep, clamp, exp, max, min, pow, dot, normalize, cross, wgslFn, cameraViewMatrix, positionPrevious, fract, step, select, abs, sin, cameraPosition, Discard } = T;

const common = /* wgsl */`
fn bqrot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0*cross(q.xyz, v); return v + q.w*t + cross(q.xyz, t); }`;
const commonFn = wgslFn(common);

// whole banana: x = ring (0..127), y = angle step (0..64)
const wholeV = wgslFn(/* wgsl */`
fn wholeV(a: vec3f, id: u32, pq: ptr<storage, array<vec4f>, read>, ext: ptr<storage, array<vec4u>, read>, geo: ptr<storage, array<vec4f>, read>) -> mat4x4f {
  let b = pq[id*2u]; let q = pq[id*2u+1u]; let va = ext[id].w & 3u; let u = u32(a.x+0.5); let t = u32(a.y+0.5) & 63u; let o = va*16384u + u*64u;
  let g = geo[o+t]; let n = geo[o+8192u+t].xyz; let tn = geo[o+((t+1u)&63u)].xyz - geo[o+((t+63u)&63u)].xyz;
  // no two bananas alike: slight stretch and girth changes
  let h = fract(vec3f(f32(id%8191u)*0.7548777, f32(id%8179u)*0.5698403, f32(id%8171u)*0.3819660));
  let k = vec3f(0.96+0.08*h.x, 0.94+0.10*h.y, 0.96+0.07*h.z);
  return mat4x4f(vec4f(b.xyz + bqrot(q, g.xyz*k)*b.w, f32(va)), vec4f(bqrot(q, normalize(n/k)), b.w), vec4f(bqrot(q, normalize(tn+vec3f(0.0,1e-6,0.0))), h.x), vec4f(h, 0.0));
}`, [commonFn]);

const heroFns = wgslFn(/* wgsl */`
fn hGeo(geo: ptr<storage, array<vec4f>, read>, o: u32, u: f32, th: f32) -> vec4f {
  let x = clamp(u,0.0,1.0)*127.0; let y = fract(th)*64.0; let i = min(u32(x),126u); let j = u32(y); let fx = x-f32(i); let fy = y-f32(j); let j0 = j&63u; let j1 = (j+1u)&63u;
  return mix(mix(geo[o+i*64u+j0],geo[o+i*64u+j1],fy), mix(geo[o+i*64u+64u+j0],geo[o+i*64u+64u+j1],fy), fx);
}`);
const heroLat = wgslFn(/* wgsl */`
fn hLat(lat: ptr<storage, array<vec4f>, read>, slot: u32, u: f32, th: f32) -> vec4f {
  if (slot == 0u) { return vec4f(0.0); } let o = (slot-1u)*512u;
  let x = clamp(u,0.0,1.0)*31.0; let y = fract(th)*16.0; let i = min(u32(x),30u); let j = u32(y); let fx = x-f32(i); let fy = y-f32(j); let j0 = j&15u; let j1 = (j+1u)&15u;
  return mix(mix(lat[o+i*16u+j0],lat[o+i*16u+j1],fy), mix(lat[o+i*16u+16u+j0],lat[o+i*16u+16u+j1],fy), fx);
}`);
// peel strips, stem, flesh and bite face of a banana that was stepped on, picked up or peeled
const heroV = wgslFn(/* wgsl */`
fn heroV(a: vec4f, x: f32, id: u32, pq: ptr<storage, array<vec4f>, read>, ext: ptr<storage, array<vec4u>, read>, geo: ptr<storage, array<vec4f>, read>, lat: ptr<storage, array<vec4f>, read>, cuts: vec4f) -> mat4x4f {
  let U0 = 0.165; let U1 = 0.935; let b = pq[id*2u]; let q = pq[id*2u+1u]; let e = ext[id]; let va = e.w & 3u; let o = va*16384u; let slot = e.z & 0x7fffffffu; let bite = f32((e.w >> 16u) & 15u);
  let strip = u32(a.y+0.5); let kind = u32(a.z+0.5); let layer = a.w; let S = b.w; let Lm = 0.265;
  let h = fract(vec3f(f32(id%8191u)*0.7548777, f32(id%8179u)*0.5698403, f32(id%8171u)*0.3819660)); let K = vec3f(0.96+0.08*h.x, 0.94+0.10*h.y, 0.96+0.07*h.z);
  let qi = vec4f(-q.xyz,q.w); let g = bqrot(qi, vec3f(0.0,-1.0,0.0));
  let pr = vec4f(f32(e.x & 255u), f32((e.x>>8u) & 255u), f32((e.x>>16u) & 255u), f32(e.x>>24u))/255.0;
  var P: vec3f; var N: vec3f; var Tn: vec3f; var u = a.x; var th = 0.0; var burst = 0.0; var tagv = 0.0;
  let c0 = cuts[strip]; let c1 = select(cuts[(strip+1u)&3u], cuts[0]+1.0, strip == 3u);
  if (kind <= 3u) {
    let isStem = kind == 3u; let sk = select(strip, 0u, isStem); let s0 = select(c0, cuts[0], isStem); let s1 = select(c1, cuts[1], isStem); let tc = (s0+s1)*0.5;
    if (isStem) { u = a.x*U0; th = x; } else {
      u = mix(U0, 1.0, a.x); let Lb = hLat(lat,slot,u,tc).w; let xx = mix(x, 0.5, 0.10*Lb*smoothstep(0.2,0.35,u)*smoothstep(0.98,0.85,u)); th = mix(c0,c1,xx); }
    let D = hLat(lat,slot,u,th); burst = D.w;
    P = hGeo(geo,o,u,th).xyz + D.xyz; N = normalize(hGeo(geo,o+8192u,u,th).xyz);
    let e1 = 0.012; let e2 = 0.02; Tn = hGeo(geo,o,u,th+e2).xyz + hLat(lat,slot,u,th+e2).xyz - hGeo(geo,o,u,th-e2).xyz - hLat(lat,slot,u,th-e2).xyz;
    if (slot != 0u) { let B = hGeo(geo,o,u+e1,th).xyz + hLat(lat,slot,u+e1,th).xyz - hGeo(geo,o,u-e1,th).xyz - hLat(lat,slot,u-e1,th).xyz; let m = cross(Tn,B); if (dot(m,m) > 1e-14) { let mm = normalize(m); N = normalize(mix(N, select(mm,-mm,dot(mm,N) < -0.6), 0.85)); } }
    let p = pr[sk]; let uf = mix(U0, U1, p);
    if (p > 0.002 && u < uf) {
      // this part is peeled away: follow a strip that curls out and then hangs under gravity
      let fc = hGeo(geo,o,uf,tc).xyz + hLat(lat,slot,uf,tc).xyz; let du = 0.03;
      let t0 = normalize(hGeo(geo,o,uf-du,tc).xyz + hLat(lat,slot,uf-du,tc).xyz - fc); let nr0 = hGeo(geo,o+8192u,uf,tc).xyz; let n0 = normalize(nr0 - t0*dot(nr0,t0)); let b0 = cross(t0,n0);
      let s = (uf-u)*Lm; let open = smoothstep(0.0,0.12,p); let M = 10; var pos = fc; var d = t0;
      let lam = 0.021 + 0.006*sin(f32(id)*1.7+f32(sk)*2.1); let phiE = (2.25 + 0.30*sin(f32(id)*0.9+f32(sk)*3.7))*open;
      for (var j = 0; j < M; j++) { let sj = (f32(j)+0.5)/f32(M)*s; let ph = phiE*(1.0-exp(-sj/lam)); d = cos(ph)*t0 + sin(ph)*n0;
        d = normalize(d + g*1.5*smoothstep(0.012,0.085,sj)*clamp(dot(g,n0)+0.5,0.0,1.0)*open); pos += d*s/f32(M); }
      let nn = normalize(cross(b0,d));  // equals n0 where the strip leaves the banana
      let ps = hGeo(geo,o,u,tc).xyz + hLat(lat,slot,u,tc).xyz; let tu = normalize(hGeo(geo,o,u-0.02,tc).xyz - hGeo(geo,o,min(u+0.02,uf),tc).xyz + vec3f(1e-7)); let nr = hGeo(geo,o+8192u,u,tc).xyz; let nu = normalize(nr - tu*dot(nr,tu)); let bu = cross(tu,nu);
      let offs = P-ps; let fl = select(mix(1.0,0.42,smoothstep(0.0,0.035,s)), 1.0, isStem); let ax = select(dot(offs,tu)*0.3, dot(offs,tu), isStem);
      let oN = N; let oT = Tn; P = pos + b0*dot(offs,bu)*mix(1.0,1.12,1.0-fl) + nn*dot(offs,nu)*fl + d*ax;
      N = normalize(b0*dot(oN,bu)*fl + nn*dot(oN,nu) + d*dot(oN,tu)*0.4); Tn = b0*dot(oT,bu) + nn*dot(oT,nu)*fl + d*dot(oT,tu);
      tagv = open;
    }
    let thick = 0.0031*smoothstep(0.03,0.2,u)*smoothstep(1.0,0.93,u)*(1.0-0.45*burst);
    P = P - N*thick*layer; if (kind == 1u) { N = -N; } if (kind == 2u) { N = normalize(Tn)*select(-1.0,1.0,x > 0.5); }
  } else {
    // flesh; kind 5 closes the bitten or natural end
    let ub = mix(0.185, 0.21, h.y) + bite*0.095; let ue = 0.952; u = mix(ub, ue, a.x); th = x;
    if (kind == 5u) { u = ub; }
    let D = hLat(lat,slot,u,th); burst = D.w; let g0 = hGeo(geo,o,u,th);
    var C = vec3f(0.0); var DC = vec3f(0.0); for (var j = 0u; j < 4u; j++) { C += hGeo(geo,o,u,f32(j)*0.25).xyz*0.25; DC += hLat(lat,slot,u,f32(j)*0.25).xyz*0.25; }
    var r = g0.xyz + D.xyz - C - DC; let R = length(r)+1e-6; let up = -g;
    var f = max(0.05,(R-0.0034)/R); let endR = sqrt(clamp((ue-u)/0.05,0.0,1.0)); let topR = select(sqrt(clamp((u-ub)/0.03+0.02,0.0,1.0)), 1.0, bite > 0.0);
    r = mix(r, normalize(r)*mix(R,0.0175,0.5), 0.45*(1.0-burst))*f*endR*topR;
    let ve = up*dot(r,up); let la = r-ve;
    N = normalize(hGeo(geo,o+8192u,u,th).xyz); N = normalize(mix(N, normalize(r + vec3f(1e-6)), 0.55)); let ax = normalize(hGeo(geo,o,u+0.03,0.0).xyz+hGeo(geo,o,u+0.03,0.5).xyz-hGeo(geo,o,u-0.03,0.0).xyz-hGeo(geo,o,u-0.03,0.5).xyz);
    N = normalize(N + ax*(0.9*(1.0-endR)-0.9*(1.0-topR))); Tn = cross(ax,N);
    if (burst > 0.001) { // crushed: flesh turns to paste, thick and lumpy, squeezed out past the skin on both sides
      let sd0 = cross(up, ax); let sd = sd0/max(length(sd0),1e-4); let rn = normalize(g0.xyz - C + vec3f(1e-7)); let cs = dot(rn,up); let sn = dot(rn,sd); let sg = sign(sn); let fi = f32(id);
      let nz = 0.62*sin(u*29.0+fi*1.3+sg*2.0) + 0.38*sin(u*53.0+fi*2.9+sg); let wL = abs(dot(D.xyz + g0.xyz - C - DC, sd))/max(abs(sn),0.25);
      let half = wL*endR*topR*(1.03+0.34*burst*(0.75+0.75*nz)); let hh = (0.0014+0.0046*sn*sn*(1.0+0.5*nz))*sqrt(endR);
      let goo = sd*sn*half + up*(cs*hh + 0.0006); let gn = normalize(sd*sn/max(half,0.004) + up*cs/hh*0.75 + ax*(-6.0*cos(u*29.0+fi*1.3+sg*2.0)-7.0*cos(u*53.0+fi*2.9+sg))*0.8*sn*sn);
      r = mix(r, goo, burst); N = normalize(mix(N, gn, burst)); Tn = normalize(cross(ax,N)); }
    if (kind == 5u) { let rr = a.x; let nz = sin(th*25.0+f32(id))*0.5+sin(th*44.0+bite)*0.3; let dish = 0.0045*(1.0-rr*rr) + 0.0012*nz*rr*(1.0-rr)*4.0; P = C + DC + r*rr + ax*dish; N = normalize(-ax + normalize(r+vec3f(1e-6))*(0.5*rr-0.12*nz)); tagv = rr; }
    else { let rag = select(0.0, 0.0011*(sin(th*25.0+f32(id))+sin(th*69.0)), bite > 0.0 && a.x < 0.01); P = C + DC + r + ax*rag; }
  }
  return mat4x4f(vec4f(b.xyz + bqrot(q,P*K)*S, f32(va)), vec4f(bqrot(q,N), S), vec4f(bqrot(q,normalize(Tn+vec3f(0.0,1e-7,0.0))), burst), vec4f(h.x, u, th, tagv));
}`, [commonFn, heroFns, heroLat]);

function grid(us, nt) {
  const p = [], ix = []; us.forEach(u => { for (let j = 0; j <= nt; j++) p.push(u, Math.round(j * 64 / nt), 0); });
  const w = nt + 1; for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < nt; j++) { const a = i * w + j, b = a + 1, c = a + w, d = c + 1; ix.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g;
}
const span = n => Array.from({ length: n }, (_, i) => Math.round(i * 127 / (n - 1)));
function heroGeo(nu, nx, fu, ft) {
  const a = [], x = [], ix = []; let n = 0;
  const patch = (us, xs, strip, kind, layers, flip) => { const base = n; us.forEach((u, i) => xs.forEach((v, j) => { a.push(u, strip, kind, layers[layers.length > 1 ? j : 0]); x.push(v); n++; })); const w = xs.length; for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < w - 1; j++) { const A = base + i * w + j, B = A + 1, C = A + w, D = C + 1; flip ? ix.push(A, C, B, B, C, D) : ix.push(A, B, C, B, D, C); } };
  const lin = k => Array.from({ length: k + 1 }, (_, i) => i / k); const us = lin(nu), xs = lin(nx);
  for (let s = 0; s < 4; s++) { patch(us, xs, s, 0, [0]); patch(us, xs, s, 1, [1], true); patch(us, [0, 0], s, 2, [0, 1], true); patch(us, [1, 1], s, 2, [0, 1]); }
  patch(lin(Math.max(4, nu >> 2)), lin(nx * 4), 0, 3, [0]); patch([0, .012, .03, .06, .1, ...lin(fu).slice(1).map(v => .1 + .84 * v), .965, .985, 1], lin(ft), 0, 4, [0]); patch([0, .25, .5, .75, .92, 1], lin(ft), 0, 5, [0], true);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aA', new THREE.Float32BufferAttribute(a, 4)); g.setAttribute('aX', new THREE.Float32BufferAttribute(x, 1)); g.setIndex(ix); return g;
}
// binary data travels as base64 inside JSON so every viewer of the page is allowed to load it
export async function loadBin(url) { const [b] = await (await fetch(url)).json(); if (Uint8Array.fromBase64) return Uint8Array.fromBase64(b).buffer; const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }
export async function loadImageData(url) { const b = await (await fetch(url)).blob(); const im = await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); const c = new OffscreenCanvas(im.width, im.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); return x.getImageData(0, 0, im.width, im.height); }
export async function arrayTex(urls, srgb, aniso) {
  const im = await Promise.all(urls.map(loadImageData)); const { width: w, height: h } = im[0]; const d = new Uint8Array(w * h * 4 * im.length); im.forEach((m, i) => d.set(m.data, i * w * h * 4));
  const t = new THREE.DataArrayTexture(d, w, h, im.length); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
export async function tex(url, srgb, aniso, rep = true) { const im = await loadImageData(url); const t = new THREE.DataTexture(new Uint8Array(im.data.buffer), im.width, im.height); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t; }

export async function buildBananas(renderer, scene, sim, meta, { aniso = 8, A = 'assets/' } = {}) {
  const [col, nr, fCol, fNr, pCol, pNr, spots] = await Promise.all([
    arrayTex([0, 1, 2, 3].map(i => `${A}banana${i}_col.jpg`), true, aniso), arrayTex([0, 1, 2, 3].map(i => `${A}banana${i}_nr.jpg`), false, aniso),
    tex(A + 'flesh_col.jpg', true, aniso), tex(A + 'flesh_nr.jpg', false, aniso), tex(A + 'pith_col.jpg', true, aniso), tex(A + 'pith_nr.jpg', false, aniso), tex(A + 'spots.jpg', false, 4)]);
  const bk = renderer.backend;
  const wrap = (buf, type, n, itemSize, Arr = Float32Array) => { const at = new THREE.StorageBufferAttribute(new Arr(itemSize), itemSize); bk.get(at).buffer = buf; return storage(at, type, n).toReadOnly(); };
  const S = { pq: wrap(sim.b.pq, 'vec4', sim.CAP * 2, 4), ext: wrap(sim.b.ext, 'uvec4', sim.CAP, 4, Uint32Array), geo: wrap(sim.b.geo, 'vec4', 65536, 4), lat: wrap(sim.b.lat, 'vec4', sim.SLOTS * 512, 4), vis: wrap(sim.b.vis, 'uint', sim.VIS * 8, 1, Uint32Array), vw: wrap(sim.b.vw, 'vec4', sim.CAP * 2, 4), hf: wrap(sim.b.hfB, 'vec2', 512 * 512, 2) };
  const uni = { dt: uniform(1 / 60), hover: uniform(-1), hf: uniform(new THREE.Vector4(-28, -46, 512 / 56, 56 / 512)), pit: uniform(new THREE.Vector4()), depth: uniform(1.7), amb: uniform(1), under: uniform(0), sun: uniform(new THREE.Vector3(0, 1, 0)), sunCol: uniform(new THREE.Color(1, 1, 1)) };
  const cuts = uniformArray(meta.map(m => { const r = m.cuts; return new THREE.Vector4(...r); }), 'vec4');
  // draw arguments
  const ind = new THREE.IndirectStorageBufferAttribute(new Uint32Array(5), 5); bk.get(ind).buffer = sim.b.args; const args = new Uint32Array(8 * 5);

  const vN = varyingProperty('vec3', 'vBN'), vT = varyingProperty('vec3', 'vBT'), vU = varyingProperty('vec4', 'vBU'), vA = varyingProperty('vec4', 'vBA'), vK = varyingProperty('vec4', 'vBK');
  // how deep below the pile surface a point is -> light that reaches it
  const pileAO = Fn(([p, size]) => { const lo = uni.pit.xz.sub(uni.pit.yw), hi = uni.pit.xz.add(uni.pit.yw), inside = step(lo.x, p.x).mul(step(p.x, hi.x)).mul(step(lo.y, p.z)).mul(step(p.z, hi.y)); const ins = uni.hf.w.mul(1.01); const pc = mix(p.xz, clamp(p.xz, lo.add(ins), hi.sub(ins)), inside); const g = pc.sub(uni.hf.xy).mul(uni.hf.z).sub(.5).toVar(), i = g.floor().toVar(), f = g.sub(i).toVar(); const at = (x, y) => S.hf.element(uint(clamp(i.y.add(y), 0, 511)).mul(512).add(uint(clamp(i.x.add(x), 0, 511)))).y; const h = mix(mix(at(0, 0), at(1, 0), f.x), mix(at(0, 1), at(1, 1), f.x), f.y); return h.sub(p.y).div(max(size, .4)); });
  const vary = (m, id) => { vN.assign(m.element(1).xyz); vT.assign(m.element(2).xyz); };

  function skinShade(uv, layer, seed, near) { // the outside of the peel
    let c = texture(col, uv).depth(layer).rgb; const ripe = fract(seed.mul(7.31)), hue = fract(seed.mul(3.17));
    // ripeness: some a little green, most yellow, some freckled
    const green = smoothstep(.80, 1., hue).mul(.55); c = mix(c, c.mul(vec3(.80, 1.03, .62)), green); c = c.mul(mix(vec3(.93, .89, .84), vec3(1.07, 1.04, .94), fract(seed.mul(11.7))));
    const sp = texture(spots, uv.mul(vec2(1, 2)).mul(1.15).add(vec2(seed.mul(17.3), seed.mul(5.9)))); const age = smoothstep(.30, 1., ripe).mul(smoothstep(.75, .55, hue));
    const fre = smoothstep(float(1).sub(age.mul(.75)), float(1.12).sub(age.mul(.55)), sp.r.add(sp.b.sub(.5).mul(.9))).mul(age.mul(1.3).min(1)); const br = clamp(fre.add(sp.g.mul(age).mul(.7)), 0, 1);
    c = mix(c, vec3(.115, .052, .018), br.mul(.88)); return { c, br };
  }
  const roughAdj = r => clamp(r.mul(.78).add(.06), .28, 1);
  function finish(m, albedo, rough, N, opts = {}) {
    const ao = vA.y, aoC = ao;
    m.colorNode = albedo; m.roughnessNode = rough; m.metalnessNode = float(0); m.normalNode = normalize(cameraViewMatrix.mul(vec4(N, 0)).xyz); m.aoNode = aoC;
    // light that has already bounced between yellow neighbours, plus a little glow through thin skin facing the sun
    const back = clamp(dot(N, uni.sun).negate(), 0, 1); m.emissiveNode = albedo.mul(albedo).mul(uni.amb).mul(float(1).sub(ao).mul(.10).mul(smoothstep(.0, .25, ao)).add(back.mul(ao).mul(.03))).add(albedo.mul(vA.z).mul(.22)); return m;
  }
  const calcA = (p, n, size, burst, id) => { const d = pileAO(p, size); const open = float(.5).add(n.y.mul(.5)); const occ = exp(max(d.sub(open.mul(.035)).add(.02), 0).mul(-9.5)); return vec4(d, clamp(max(occ.mul(mix(.55, 1, open)), uni.under.mul(.42).mul(exp(p.distance(cameraPosition).mul(-1.3)))), .035, 1), select(int(id).equal(int(uni.hover)), float(1), float(0)), burst); };

  function wholeMat(L) {
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.FrontSide }); const near = L < 3;
    m.positionNode = Fn(() => {
      const id = S.vis.element(uint(L * sim.VIS).add(instanceIndex)).toVar(); const a = attribute('position', 'vec3'); const M = wholeV(a, id, S.pq, S.ext, S.geo).toVar(); const p = M.element(0).toVar(), n = M.element(1).toVar(), k = M.element(3);
      vN.assign(n.xyz); vT.assign(M.element(2).xyz); vU.assign(vec4(a.y.div(64), a.x.div(127), p.w, k.x)); vA.assign(calcA(p.xyz, n.xyz, n.w, 0, id)); positionPrevious.assign(p.xyz.sub(S.vw.element(id.mul(2)).xyz.mul(uni.dt))); return p.xyz;
    })();
    const uv = vU.xy, layer = int(vU.z.add(.5)); const { c, br } = skinShade(uv, layer, vU.w, near); const s = texture(nr, uv).depth(layer); let N = normalize(vN);
    if (near) { const t = s.xy.mul(2).sub(1).mul(1.15); const Tt = normalize(vT.sub(N.mul(dot(vT, N)))), B = cross(N, Tt); N = normalize(N.mul(max(.2, float(1).sub(dot(t, t))).sqrt()).add(Tt.mul(t.x)).add(B.mul(t.y))); }
    finish(m, c, roughAdj(s.z).add(br.mul(.12)), N); m.specularIntensity = .8; return m;
  }
  const uvA = attribute('aA', 'vec4'), uvX = attribute('aX', 'float');
  function heroMat(L) {
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide });
    m.positionNode = Fn(() => {
      const id = S.vis.element(uint(L * sim.VIS).add(instanceIndex)).toVar(); const va = S.ext.element(id).w.bitAnd(3); const M = heroV(uvA, uvX, id, S.pq, S.ext, S.geo, S.lat, cuts.element(va)).toVar(); const p = M.element(0).toVar(), n = M.element(1).toVar(), t = M.element(2).toVar(), k = M.element(3).toVar();
      vN.assign(n.xyz); vT.assign(t.xyz); vU.assign(vec4(k.z, k.y, p.w, k.x)); vA.assign(calcA(p.xyz, n.xyz, n.w, t.w, id)); vK.assign(vec4(uvA.z, k.w, uvX, uvA.x)); positionPrevious.assign(p.xyz.sub(S.vw.element(id.mul(2)).xyz.mul(uni.dt))); return p.xyz;
    })();
    const uv = vU.xy, layer = int(vU.z.add(.5)), kind = vK.x, burst = vA.w; const { c, br } = skinShade(uv, layer, vU.w, true); const s = texture(nr, uv).depth(layer);
    const isIn = step(.5, kind).mul(step(kind, 1.5)), isEdge = step(1.5, kind).mul(step(kind, 2.5)), isFlesh = step(3.5, kind), isBite = step(4.5, kind);
    const fuv = vec2(uv.x.mul(2).add(vU.w.mul(9)), uv.y.mul(3)); let fc = texture(fCol, fuv).rgb; const fn = texture(fNr, fuv), pc = texture(pCol, fuv.mul(vec2(1.5, 1))).rgb, pn = texture(pNr, fuv.mul(vec2(1.5, 1)));
    // cut face: three seed chambers around a paler core
    const r = vK.y, ang = uv.x.mul(6.28318); const lobes = sin(ang.mul(3)).mul(.5).add(.5); const seeds = smoothstep(.10, .0, abs(r.sub(.33))).mul(smoothstep(.55, .95, sin(ang.mul(9)).mul(.5).add(.5))).mul(.75); let face = mix(vec3(.93, .82, .55), vec3(.86, .70, .38), smoothstep(.62, .2, r).mul(lobes.mul(.6).add(.4))); face = mix(face, vec3(.13, .07, .03), seeds); face = mix(face, vec3(.95, .87, .64), smoothstep(.06, .0, abs(r.sub(.62))).mul(.5));
    fc = mix(fc, face, isBite); fc = fc.mul(vec3(1, .955, .82)); fc = mix(fc, fc.mul(vec3(.97, .88, .66)), burst.mul(.6));
    const mush = texture(spots, uv.mul(vec2(3, 5))).b; fc = fc.mul(mix(1, mush.mul(.35).add(.82), burst));
    const skin = mix(c, c.mul(vec3(.74, .60, .46)), burst.mul(smoothstep(.25, .8, mush)).mul(.55));
    const alb = mix(mix(mix(skin, pc.mul(vec3(1, .97, .88)), isIn), vec3(.86, .74, .36), isEdge), fc, isFlesh); const rg = mix(mix(roughAdj(s.z).add(br.mul(.12)), pn.z, max(isIn, isEdge)), fn.z.mul(mix(1, .55, burst)), isFlesh);
    const nt = mix(mix(s.xy, pn.xy, isIn), fn.xy, isFlesh).mul(2).sub(1).mul(mix(1.15, mix(.75, .32, isFlesh), max(isFlesh, isIn))).mul(float(1).sub(isEdge)); let N = normalize(vN); const Tt = normalize(vT.sub(N.mul(dot(vT, N)))), B = cross(N, Tt); N = normalize(N.mul(max(.2, float(1).sub(dot(nt, nt))).sqrt()).add(Tt.mul(nt.x)).add(B.mul(nt.y)));
    finish(m, alb, rg, N); m.clearcoatNode = burst.mul(isFlesh).mul(.6); m.clearcoatRoughnessNode = float(.25); m.specularIntensity = .8; return m;
  }
  const geos = [grid(span(65).map(v => v), 32), grid([0, 1, 3, 7, 11, 15, 20, 25, 30, 36, 44, 52, 60, 68, 76, 84, 92, 100, 107, 113, 118, 122, 125, 127], 16), grid([0, 2, 9, 16, 22, 30, 42, 56, 70, 84, 97, 109, 118, 124, 127], 10), grid([0, 6, 15, 24, 40, 62, 84, 104, 119, 126], 7), grid([0, 14, 25, 52, 86, 115, 127], 5), heroGeo(72, 10, 48, 32), heroGeo(26, 4, 16, 12), grid([0, 15, 25, 46, 74, 101, 119, 127], 7)];
  const meshes = []; geos.forEach((g, L) => {
    args.set([g.index.count, 0, 0, 0, 0], L * 5); g.setIndirect(ind, (16 + L * 5) * 4); let m;
    if (L < 5) m = wholeMat(L); else if (L < 7) m = heroMat(L); else { m = new THREE.MeshBasicNodeMaterial(); m.positionNode = Fn(() => { const id = S.vis.element(uint(7 * sim.VIS).add(instanceIndex)).toVar(); return wholeV(attribute('position', 'vec3'), id, S.pq, S.ext, S.geo).element(0).xyz; })(); }
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; if (L === 7) { mesh.layers.set(1); mesh.castShadow = true; } else { mesh.receiveShadow = true; mesh.castShadow = L >= 5; if (L >= 5) mesh.layers.enable(1); } mesh.renderOrder = L; scene.add(mesh); meshes.push(mesh);
  });
  renderer.backend.device.queue.writeBuffer(sim.b.args, 64, args);
  return { uni, meshes, S, tex: { col, nr, fCol, fNr } };
}
