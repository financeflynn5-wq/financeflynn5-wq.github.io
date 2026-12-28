// Banana pit physics. Everything here runs on the GPU as WebGPU compute.
// Each banana is a rigid body made of 6 overlapping spheres that follow its real curve.
// Only bananas that can matter this frame (awake, near the surface, or near you) enter the
// collision grid, so a million settled bananas cost almost nothing.

export const SPH = 6;
export const HF = 512;            // surface height field resolution
export const LAT_U = 32, LAT_T = 16, LAT = LAT_U * LAT_T;   // squish lattice per banana
const GX = 512, GY = 16, GZ = 512, CELLS = GX * GY * GZ;
export const LODS = 7;            // 0-4 whole bananas, 5 hero close, 6 hero far
export const FLAG = { VAR: 3, ASLEEP: 256, LIVE: 512, HELD: 1024 };

const header = /* wgsl */`
const SPH = ${SPH}u; const HF = ${HF}u; const LATU = ${LAT_U}u; const LATT = ${LAT_T}u; const LAT = ${LAT}u;
const GX = ${GX}u; const GY = ${GY}u; const GZ = ${GZ}u; const CELLS = ${CELLS}u;
const ASLEEP = 256u; const LIVE = 512u; const HELD = 1024u; const PI = 3.14159265;
struct PQ { p: vec4f, q: vec4f };                       // position + size, orientation
struct VW { v: vec4f, w: vec4f };                       // velocity + rest timer, spin
struct Ext { peel: u32, sq: u32, slot: u32, flags: atomic<u32> };
struct Cap { a: vec4f, b: vec4f, v: vec4f };
struct Foot { p: vec4f, q: vec4f, v: vec4f };
struct U {
  dt: f32, time: f32, N: u32, frame: u32,
  pit: vec4f,      // centre x, half x, centre z, half z
  pit2: vec4f,     // depth, largest sphere radius, cell size, 1/cell
  yard: vec4f,     // x0,x1,z0,z1
  hf: vec4f,       // x0,z0,1/cell,cell
  pl: vec4f,       // player position (feet), wake radius
  desk0: vec4f, desk1: vec4f,
  caps: array<Cap,8>,
  feet: array<Foot,2>,
  spawn: vec4u,    // start,count,seed,capacity
  spawnP: vec4f,   // size,y0,dy,speed
  ro: vec4f, rd: vec4f,
  cam: vec4f,      // camera position, 1 if below the surface
  lod: vec4f, lod2: vec4f,
  planes: array<vec4f,6>,
  sunX: vec4f, sunY: vec4f, sunZ: vec4f,   // sun view box
  slots: vec4u,    // slot count, list capacity, relevant capacity, held id+1
  nc: vec4f,
  grow: vec4f,     // the pit is widening: everything outside this box gets woken so it can slump
  grow2: vec4f,    // widening now, how far the floor sank this frame, refresh everything, heavy rain
};
struct Geo { pos: vec4f, nrm: vec4f };
fn qrot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0*cross(q.xyz, v); return v + q.w*t + cross(q.xyz, t); }
fn qinv(q: vec4f) -> vec4f { return vec4f(-q.xyz, q.w); }
fn qmul(a: vec4f, b: vec4f) -> vec4f { return vec4f(a.w*b.xyz + b.w*a.xyz + cross(a.xyz,b.xyz), a.w*b.w - dot(a.xyz,b.xyz)); }
fn hash(n: u32) -> u32 { var x = n; x = (x ^ 61u) ^ (x >> 16u); x *= 9u; x = x ^ (x >> 4u); x *= 0x27d4eb2du; x = x ^ (x >> 15u); return x; }
fn rnd(s: ptr<function,u32>) -> f32 { *s = hash(*s + 0x9e3779b9u); return f32(*s >> 8u) / 16777216.0; }
fn cellIdx(c: vec3i) -> u32 { return (u32(c.x) & (GX-1u)) | ((u32(c.z) & (GZ-1u)) << 9u) | ((u32(c.y) & (GY-1u)) << 18u); }
fn groundAt(p: vec2f) -> f32 { return select(0.0, -u.pit2.x, abs(p.x-u.pit.x) < u.pit.y && abs(p.y-u.pit.z) < u.pit.w); }
fn hfIn(p: vec2f) -> vec2f { let c = u.pit.xz; let h = u.pit.yw; if (abs(p.x-c.x) < h.x && abs(p.y-c.y) < h.y) { return clamp(p, c-h+u.hf.w*0.51, c+h-u.hf.w*0.51); } return p; }
fn hfCell(p: vec2f) -> vec2i { return clamp(vec2i(floor((hfIn(p) - u.hf.xy)*u.hf.z)), vec2i(0), vec2i(i32(HF)-1)); }
fn mCell(p: vec2f) -> u32 { let c = clamp(vec2i(floor((p - u.hf.xy)*u.hf.z*0.125)), vec2i(0), vec2i(63)); return u32(c.y)*64u + u32(c.x); }
fn sqOf(e: u32, s: u32) -> f32 { return f32((e >> (s*5u)) & 31u) / 31.0; }
`;

const decl = {
  u: 'var<uniform> u: U;',
  pq: 'var<storage,read_write> pq: array<PQ>;',
  vw: 'var<storage,read_write> vw: array<VW>;',
  ext: 'var<storage,read_write> ext: array<Ext>;',
  sphT: 'var<storage,read_write> sphT: array<vec4f>;',        // [variant*SPH+s] local centre, radius
  rel: 'var<storage,read_write> rel: array<u32>;',
  act: 'var<storage,read_write> act: array<u32>;',
  cnt: 'var<storage,read_write> cnt: array<atomic<u32>>;',     // see CNT
  args: 'var<storage,read_write> args: array<u32>;',
  num: 'var<storage,read_write> num: array<u32>;',            // [relevant, active], readable during indirect passes
  cells: 'var<storage,read_write> cells: array<atomic<u32>>;',
  cellsP: 'var<storage,read_write> cellsP: array<u32>;',
  sum: 'var<storage,read_write> sum: array<u32>;',
  sphC: 'var<storage,read_write> sphC: array<u32>;',
  srt: 'var<storage,read_write> srt: array<vec4f>;',
  srtId: 'var<storage,read_write> srtId: array<u32>;',
  dlt: 'var<storage,read_write> dlt: array<array<vec4f,3>>;',
  hfA: 'var<storage,read_write> hfA: array<atomic<u32>>;',
  mask: 'var<storage,read_write> mask: array<atomic<u32>>;',   // frame in which something last moved, 0.9 m squares
  hfB: 'var<storage,read_write> hfB: array<vec2f>;',           // [min, smooth]
  vis: 'var<storage,read_write> vis: array<u32>;',
  geo: 'var<storage,read_write> geo: array<vec4f>;',
  lat: 'var<storage,read_write> lat: array<vec4f>;',
  slotOwner: 'var<storage,read_write> slotOwner: array<u32>;',
  foot: 'var<storage,read_write> footL: array<u32>;',
  sole: 'var<storage,read_write> sole: array<f32>;',
  probe: 'var<storage,read_write> probe: array<f32>;',
};
// counters: 0 relevant, 1 active, 2.. visible per LOD, 9 shadow, 10 foot list, 11 slot alloc, 12 squish energy,
// 13 pick t, 14 pick id, 15 impacts
const sphereWorld = /* wgsl */`
fn sph(id: u32, s: u32, b: PQ, variant: u32, sq: u32) -> vec4f {
  let l = sphT[variant*SPH+s]; return vec4f(b.p.xyz + qrot(b.q, l.xyz*b.p.w), l.w*b.p.w*(1.0-0.72*sqOf(sq,s))); }`;

const passes = {
  spawn: { b: ['u','pq','vw','ext'], wg: 64, src: `
  if (id.x >= u.spawn.y) { return; }
  let i = 4u + (u.spawn.x + id.x) % (u.spawn.w - 4u); var s = hash(i*7919u + u.spawn.z);
  let m = 0.14*max(1.0,u.spawnP.x);
  let hx = max(u.pit.y - m, 0.05); let hz = max(u.pit.w - m, 0.05);
  let x = u.pit.x + (rnd(&s)*2.0-1.0)*hx; let z = u.pit.z + (rnd(&s)*2.0-1.0)*hz;
  let y = u.spawnP.y + rnd(&s)*u.spawnP.z;
  let a = rnd(&s)*6.2831853; let b = rnd(&s)*6.2831853; let c = rnd(&s);
  pq[i].p = vec4f(x,y,z, u.spawnP.x*(0.9+0.2*rnd(&s)));
  pq[i].q = vec4f(sqrt(1.0-c)*sin(a), sqrt(1.0-c)*cos(a), sqrt(c)*sin(b), sqrt(c)*cos(b));
  vw[i].v = vec4f((rnd(&s)-0.5)*0.5, -u.spawnP.w, (rnd(&s)-0.5)*0.5, 0.0);
  vw[i].w = vec4f((rnd(&s)-0.5)*9.0,(rnd(&s)-0.5)*9.0,(rnd(&s)-0.5)*9.0,0.0);
  ext[i].peel = 0u; ext[i].sq = 0u; ext[i].slot = 0u;
  atomicStore(&ext[i].flags, (hash(i*31u+u.spawn.z) & 3u) | LIVE);` },

  classify: { b: ['u','pq','vw','ext','rel','act','cnt','hfB','mask'], wg: 128, src: `
  let i = id.x + id.y*u32(u.nc.x)*128u; if (i >= u.N) { return; }
  let p = pq[i].p; var f = atomicLoad(&ext[i].flags); if ((f & LIVE) == 0u || (f & HELD) != 0u) { return; }
  let c = hfCell(p.xz); let bury = hfB[u32(c.y)*HF+u32(c.x)].x - p.y; let deep = 0.035 + 0.195*p.w;
  if (p.y < -0.05) {
    if (u.grow2.y > 0.0 && (f & ASLEEP) != 0u) { pq[i].p.y = p.y - u.grow2.y; }       // settled bananas ride the floor down
    if (u.grow2.x > 0.0 && (f & ASLEEP) != 0u && (p.x < u.grow.x || p.x > u.grow.y || p.z < u.grow.z || p.z > u.grow.w)) { atomicAnd(&ext[i].flags, ~ASLEEP); vw[i].v = vec4f(0.0); vw[i].w = vec4f(0.0); f = f & ~ASLEEP; }
  }
  // player influence
  var near = false; let mv = u.pl.w;
  { let dy = clamp(p.y, u.pl.y-0.1, u.pl.y+1.85); let d = distance(p.xyz, vec3f(u.pl.x, dy, u.pl.z)); near = d < 0.75 + 0.2*p.w;
    if (near && (f & ASLEEP) != 0u && mv > 0.0 && d < mv + 0.12*p.w) { atomicAnd(&ext[i].flags, ~ASLEEP); vw[i].v = vec4f(vw[i].v.xyz,0.0); f = f & ~ASLEEP; } }
  if ((f & ASLEEP) != 0u) { if (!near && (bury > deep + 0.09*p.w || (u.grow2.z < 0.5 && atomicLoad(&mask[mCell(p.xz)]) + 2u < u.frame))) { return; } }
  else {
    if (vw[i].v.w >= 1.0) { vw[i].v.w = 0.0; }           // somebody woke us
    let c0 = p.xz; for (var a = -1.0; a < 1.5; a += 1.0) { for (var b = -1.0; b < 1.5; b += 1.0) { atomicMax(&mask[mCell(c0 + vec2f(a,b)*0.7)], u.frame); } }
    if (bury > deep && !near && dot(vw[i].v.xyz,vw[i].v.xyz) < 0.5) { atomicOr(&ext[i].flags, ASLEEP); vw[i].v = vec4f(0.0,0.0,0.0,1.0); vw[i].w = vec4f(0.0); }
    else { let k = atomicAdd(&cnt[1],1u); if (k < u.slots.z) { act[k] = i; } }
  }
  let k = atomicAdd(&cnt[0],1u); if (k < u.slots.z) { rel[k] = i; }` },

  mkargs: { b: ['u','cnt','args','num'], wg: 1, src: `
  let r = min(atomicLoad(&cnt[0]),u.slots.z); let a = min(atomicLoad(&cnt[1]),u.slots.z);
  args[0] = (r+63u)/64u; args[1] = 1u; args[2] = 1u; args[3] = (a+63u)/64u; args[4] = 1u; args[5] = 1u;
  num[0] = r; num[1] = a; atomicStore(&cnt[12],0u); atomicStore(&cnt[15],0u);` },

  clear: { b: ['cellsP'], wg: 256, src: `cellsP[id.x] = 0u;` },

  count: { b: ['u','pq','ext','sphT','rel','num','cells','sphC'], wg: 64, pre: sphereWorld, src: `
  if (id.x >= num[0]) { return; } let i = rel[id.x]; let b = pq[i]; let va = atomicLoad(&ext[i].flags) & 3u; let sq = ext[i].sq;
  for (var s = 0u; s < SPH; s++) { let c = cellIdx(vec3i(floor(sph(i,s,b,va,sq).xyz*u.pit2.w))); sphC[id.x*SPH+s] = c; atomicAdd(&cells[c],1u); }` },

  sum1: { b: ['cellsP','sum'], wg: 64, src: `var t = 0u; let o = id.x*64u; for (var k=0u;k<64u;k++) { t += cellsP[o+k]; } sum[id.x] = t;` },
  sum2: { b: ['sum'], wg: 64, src: `if (id.x >= 1024u) { return; } var t = 0u; let o = id.x*64u; for (var k=0u;k<64u;k++) { t += sum[o+k]; } sum[65536u+id.x] = t;` },
  sum3: { b: ['sum'], wg: 1, src: `var t = 0u; for (var k=0u;k<1024u;k++) { let v = sum[65536u+k]; sum[65536u+k] = t; t += v; }` },
  sum4: { b: ['sum'], wg: 64, src: `if (id.x >= 1024u) { return; } var t = sum[65536u+id.x]; let o = id.x*64u; for (var k=0u;k<64u;k++) { let v = sum[o+k]; sum[o+k] = t; t += v; }` },
  sum5: { b: ['cellsP','sum'], wg: 64, src: `var t = sum[id.x]; let o = id.x*64u; for (var k=0u;k<64u;k++) { t += cellsP[o+k]; cellsP[o+k] = t; } if (id.x == 65535u) { cellsP[CELLS] = t; }` },

  scatter: { b: ['pq','ext','sphT','rel','num','cells','sphC','srt','srtId'], wg: 64, pre: sphereWorld, src: `
  if (id.x >= num[0]) { return; } let i = rel[id.x]; let b = pq[i]; let f = atomicLoad(&ext[i].flags); let sq = ext[i].sq;
  for (var s = 0u; s < SPH; s++) { let k = atomicSub(&cells[sphC[id.x*SPH+s]],1u) - 1u; srt[k] = sph(i,s,b,f&3u,sq); srtId[k] = i; }` },

  solve: { b: ['u','pq','vw','ext','sphT','act','num','cellsP','srt','srtId','dlt'], wg: 64, pre: sphereWorld + `
  var<private> P: vec4f; var<private> Q: vec4f; var<private> V: vec3f; var<private> W: vec3f; var<private> iI: vec3f;
  var<private> dv: vec3f; var<private> dw: vec3f; var<private> dx: vec3f; var<private> da: vec3f; var<private> n_: f32; var<private> hit: f32;
  fn invI(x: vec3f) -> vec3f { return qrot(Q, iI*qrot(qinv(Q), x)); }
  fn contact(r: vec3f, n: vec3f, pen: f32, vo: vec3f, share: f32, mu: f32, soft: f32) {
    // position based: overlap is pushed apart and the push becomes velocity, which is what lets deep piles stand
    if (pen <= 0.0) { return; }
    let rel = V + cross(W,r) - vo; let vn = dot(rel,n); let rn = cross(r,n); let k = 1.0/(1.0+dot(rn,invI(rn)));
    let pc = min(pen, max(-vn,0.0)*u.dt + 1.6*u.dt*P.w)*soft; let tg = (rel - n*vn)*u.dt; let lt = length(tg);
    var J = n*pc*share; if (lt > 1e-7) { J -= tg/lt*min(lt, mu*(pc+0.0001))*share; }
    dv += J*k; dw += invI(cross(r,J))*k; hit += max(-vn,0.0)*share; n_ += 1.0;
  }`, src: `
  if (id.x >= num[1]) { return; } let i = act[id.x]; let b = pq[i]; P = b.p; Q = b.q; V = vw[i].v.xyz; W = vw[i].w.xyz;
  let f = atomicLoad(&ext[i].flags); let va = f & 3u; let sq = ext[i].sq;
  let s2 = P.w*P.w; iI = 1.0/(vec3f(0.0026,0.0030,0.0007)*s2);
  dv = vec3f(0.0); dw = dv; dx = dv; da = dv; n_ = 0.0; hit = 0.0; let mi = P.w*P.w*P.w; let sp = length(V);
  var tests = 0u;
  for (var s = 0u; s < SPH; s++) {
    let c = sph(i,s,b,va,sq); let r = c.xyz - P.xyz; let R = c.w; let reach = R + u.pit2.y;
    let lo = vec3i(floor((c.xyz-reach)*u.pit2.w)); let hi = vec3i(floor((c.xyz+reach)*u.pit2.w));
    for (var z = lo.z; z <= hi.z; z++) { for (var y = lo.y; y <= hi.y; y++) { for (var x = lo.x; x <= hi.x; x++) {
      let ci = cellIdx(vec3i(x,y,z)); let e1 = cellsP[ci+1u];
      for (var k = cellsP[ci]; k < e1 && tests < 6000u; k++) {
        let o = srt[k]; let d = c.xyz - o.xyz; let d2 = dot(d,d); let rr = (R + o.w)*1.03; tests++;
        if (d2 >= rr*rr || d2 < 1e-12) { continue; }
        let j = srtId[k]; if (j == i) { continue; }
        let dist = sqrt(d2); let n = d/dist; let asl = (atomicLoad(&ext[j].flags) & ASLEEP) != 0u;
        var vo = vec3f(0.0); var share = 1.0;
        if (!asl) { let mj = pow(pq[j].p.w,3.0); share = mj/(mi+mj); vo = vw[j].v.xyz + cross(vw[j].w.xyz, o.xyz - pq[j].p.xyz); }
        else if (sp > 0.9 && (u.grow2.w < 0.5 || n.y < 0.4) && dist < rr && mi > 0.3*pow(pq[j].p.w,3.0)) { atomicAnd(&ext[j].flags, ~ASLEEP); share = 0.6; }
        contact(r - n*R, n, rr-dist, vo, share, 0.55, 1.0);
      } } } }
    // the pit, the deck, the yard walls
    let p = c.xyz; let q = vec2f(abs(p.x-u.pit.x)-u.pit.y, abs(p.z-u.pit.z)-u.pit.w); let sg = vec2f(sign(p.x-u.pit.x), sign(p.z-u.pit.z)); let out = max(q.x,q.y);
    if (out > 0.0) {
      if (p.y > -0.3) { if (p.y < R) { contact(vec3f(r.x,r.y-R,r.z), vec3f(0,1,0), R-p.y, vec3f(0.0), 1.0, 0.6, 1.0); } }
      else if (q.x > q.y) { contact(r, vec3f(-sg.x,0,0), min(q.x+R,0.1), vec3f(0.0), 1.0, 0.4, 1.0); } else { contact(r, vec3f(0,0,-sg.y), min(q.y+R,0.1), vec3f(0.0), 1.0, 0.4, 1.0); }
    } else {
      if (p.y < R - u.pit2.x) { contact(vec3f(r.x,r.y-R,r.z), vec3f(0,1,0), R-u.pit2.x-p.y, vec3f(0.0), 1.0, 0.6, 1.0); }
      let yy = max(p.y,0.0);
      if (q.x > -R && yy < R) { let d = vec2f(-q.x,yy); let l = max(length(d),1e-5); if (l < R) { let n = vec3f(-sg.x*d.x,d.y,0.0)/l; contact(r-n*R, n, R-l, vec3f(0.0), 1.0, 0.4, 1.0); } }
      if (q.y > -R && yy < R) { let d = vec2f(-q.y,yy); let l = max(length(d),1e-5); if (l < R) { let n = vec3f(0.0,d.y,-sg.y*d.x)/l; contact(r-n*R, n, R-l, vec3f(0.0), 1.0, 0.4, 1.0); } }
    }
    if (p.x < u.yard.x+R) { contact(r, vec3f(1,0,0), u.yard.x+R-p.x, vec3f(0.0), 1.0, 0.3, 1.0); } if (p.x > u.yard.y-R) { contact(r, vec3f(-1,0,0), p.x-u.yard.y+R, vec3f(0.0), 1.0, 0.3, 1.0); }
    if (p.z < u.yard.z+R) { contact(r, vec3f(0,0,1), u.yard.z+R-p.z, vec3f(0.0), 1.0, 0.3, 1.0); } if (p.z > u.yard.w-R) { contact(r, vec3f(0,0,-1), p.z-u.yard.w+R, vec3f(0.0), 1.0, 0.3, 1.0); }
    // desk
    { let l = p - u.desk0.xyz; let h = u.desk1.xyz; let cl = clamp(l,-h,h); let d = l-cl; let dd = length(d);
      if (dd < R) { if (dd > 1e-5) { contact(r - d/dd*R, d/dd, R-dd, vec3f(0.0), 1.0, 0.5, 1.0); } else { contact(r, vec3f(0,1,0), min(0.05,h.y-l.y+R), vec3f(0.0), 1.0, 0.5, 1.0); } } }
    // the sole of a boot carrying your weight: whatever is under it goes down, not sideways
    var under = false;
    for (var k = 0u; k < 2u; k++) { let F = u.feet[k]; if (F.p.w < 0.5) { continue; } let l = qrot(qinv(F.q), p-F.p.xyz); if (abs(l.x) < 0.046+R*0.3 && abs(l.z) < 0.138+R*0.3 && l.y > -R && l.y < 0.11) { under = true; contact(r, vec3f(0,-1,0), min(l.y+R*0.45,0.03), vec3f(0.0), 1.0, 0.8, 0.5); dv -= V*u.dt*0.7; dw -= W*u.dt*0.7; n_ += 1.0; } }
    // you
    for (var k = 0u; k < 8u; k++) { let ca = u.caps[k]; if (ca.a.w <= 0.0) { continue; } let ab = ca.b.xyz-ca.a.xyz; let t = clamp(dot(p-ca.a.xyz,ab)/max(dot(ab,ab),1e-6),0.0,1.0); let d = p-(ca.a.xyz+ab*t); let l = length(d); let rr = R+ca.a.w;
      if (l < rr && l > 1e-5) { let n = d/l; var soft = 1.0; if (ca.b.w > 0.5) { if (under) { continue; } soft = mix(0.35, 0.05, smoothstep(0.1,0.7,-n.y)); } contact(r-n*R, n, min(rr-l,0.05), ca.v.xyz, 1.0, 0.25, soft); } }
  }
  let w = 1.0/max(1.0, n_*u.nc.z);
  dlt[id.x][0] = vec4f(dv*w, n_); dlt[id.x][1] = vec4f(dw*w, hit); dlt[id.x][2] = vec4f(0.0);` },

  integrate: { b: ['u','pq','vw','ext','act','num','dlt','cnt'], wg: 64, src: `
  if (id.x >= num[1]) { return; } let i = act[id.x]; let h = u.dt; let d0 = dlt[id.x][0]; let d1 = dlt[id.x][1]; let sc = pq[i].p.w;
  var p = pq[i].p.xyz + d0.xyz; var q = pq[i].q; q = normalize(q + 0.5*qmul(vec4f(d1.xyz,0.0), q));
  var v = vw[i].v.xyz + d0.xyz/h; var w = vw[i].w.xyz + d1.xyz/h; var t = vw[i].v.w;
  if (d0.w > 1.5) { v *= 0.992; w *= 0.975; }
  let vm = 9.0; let l = length(v); if (l > vm) { v *= vm/l; } let lw = length(w); if (lw > 24.0) { w *= 24.0/lw; }
  let e = dot(v,v) + dot(w,w)*0.004*sc*sc;
  if (e < 0.02 && d0.w > 0.5) { t += h*select(2.6, 7.0, u.grow2.w > 0.5); let k = clamp(t*1.5,0.0,1.0); v *= 1.0-0.12*k; w *= 1.0-0.15*k; } else { t = max(0.0, t - h*2.0); }
  if (d1.w > 2.5) { atomicAdd(&cnt[15], u32(min(d1.w,20.0)*10.0)); }
  if (t >= 1.0) { atomicOr(&ext[i].flags, ASLEEP); pq[i].p = vec4f(p,sc); pq[i].q = q; vw[i].v = vec4f(0.0,0.0,0.0,1.0); vw[i].w = vec4f(0.0); return; }
  v.y -= 9.81*h*(1.0 - 0.7*smoothstep(1.0, 3.0, vw[i].w.w)); let sp = length(v); v -= v*min(0.4, 0.23*sp/max(sc,0.4)*h);      // air drag, about 6.5 m/s terminal
  w *= 0.9995; p += v*h; q = normalize(q + 0.5*h*qmul(vec4f(w,0.0), q));
  if (p.y < -u.pit2.x-0.6 || any(p != p)) { p = vec3f(u.pit.x,1.0,u.pit.z); v = vec3f(0.0); w = v; q = vec4f(0.0,0.0,0.0,1.0); }
  pq[i].p = vec4f(p,sc); pq[i].q = q; vw[i].v = vec4f(v,t); vw[i].w = vec4f(w, mix(vw[i].w.w, min(d0.w,8.0), 0.12));` },

  hfClear: { b: ['u','hfA','mask'], wg: 256, src: `let x = id.x % HF; let y = id.x / HF; if (u.grow2.z < 0.5 && atomicLoad(&mask[(y/8u)*64u+x/8u]) + 2u < u.frame) { return; } let g = groundAt(u.hf.xy + (vec2f(f32(x),f32(y))+0.5)*u.hf.w); atomicStore(&hfA[id.x], u32((g+64.0)*2000.0));` },
  hfSplat: { b: ['u','pq','vw','ext','sphT','rel','num','hfA'], wg: 64, pre: sphereWorld, src: `
  if (id.x >= num[0]) { return; } let i = rel[id.x]; let v = vw[i].v.xyz; if ((atomicLoad(&ext[i].flags) & ASLEEP) == 0u && (dot(v,v) > 1.6 || vw[i].w.w < 1.2)) { return; } let b = pq[i]; let va = atomicLoad(&ext[i].flags) & 3u; let sq = ext[i].sq;
  for (var s = 0u; s < SPH; s++) { let c = sph(i,s,b,va,sq); let g = hfCell(c.xz); atomicMax(&hfA[u32(g.y)*HF+u32(g.x)], u32((c.y+c.w+64.0)*2000.0));
    if (c.w > u.hf.w*0.6) { let k = i32(ceil(c.w/u.hf.w)); for (var a = -k; a <= k; a++) { for (var d = -k; d <= k; d++) { let o = vec2f(f32(a),f32(d))*u.hf.w; let r2 = c.w*c.w-dot(o,o); if (r2 > 0.0) { let g2 = hfCell(c.xz+o); atomicMax(&hfA[u32(g2.y)*HF+u32(g2.x)], u32((c.y+sqrt(r2)+64.0)*2000.0)); } } } } }` },
  hfBlur: { b: ['u','hfA','hfB'], wg: 64, src: `
  let x = i32(id.x % HF); let y = i32(id.x / HF); var mn = 1e9; var av = 0.0; var ws = 0.0; let own = groundAt(u.hf.xy + (vec2f(f32(x),f32(y))+0.5)*u.hf.w);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) { let c = clamp(vec2i(x+i,y+j),vec2i(0),vec2i(i32(HF)-1)); let v = f32(atomicLoad(&hfA[u32(c.y)*HF+u32(c.x)]))/2000.0-64.0;
    let g = groundAt(u.hf.xy + (vec2f(c)+0.5)*u.hf.w); if (g != own) { continue; }
    mn = min(mn,v); let w = 1.0/(1.0+f32(i*i+j*j)); av += v*w; ws += w; } }
  let o = hfB[id.x]; hfB[id.x] = vec2f(mn, mix(o.y, av/ws, 0.25));` },

  cull: { b: ['u','pq','ext','hfB','vis','cnt'], wg: 128, src: `
  let i = id.x + id.y*u32(u.nc.x)*128u; if (i >= u.N) { return; }
  let p = pq[i].p; let f = atomicLoad(&ext[i].flags); if ((f & LIVE) == 0u) { return; }
  let c = hfCell(p.xz); let bury = hfB[u32(c.y)*HF+u32(c.x)].x - p.y; let R = 0.15*p.w; let d = distance(p.xyz,u.cam.xyz);
  let hero = ext[i].slot != 0u || ext[i].peel != 0u || (f & HELD) != 0u;
  let hidden = bury > 0.10 + 0.115*p.w;
  if (hidden && d > 1.1 + 0.4*p.w) { return; }
  // sun shadow list
  if (bury < 0.03 + 0.09*p.w) { let l = vec3f(dot(p.xyz,u.sunX.xyz)-u.sunX.w, dot(p.xyz,u.sunY.xyz)-u.sunY.w, 0.0); if (abs(l.x) < u.sunZ.w+R && abs(l.y) < u.sunZ.w+R) { let k = atomicAdd(&cnt[9],1u); if (k < u.slots.y) { vis[7u*u.slots.y+k] = i; } } }
  for (var k = 0u; k < 6u; k++) { if (dot(u.planes[k].xyz,p.xyz)+u.planes[k].w < -R) { return; } }
  let e = d/p.w*u.lod2.z; var L = 4u; if (e < u.lod.x) { L = 0u; } else if (e < u.lod.y) { L = 1u; } else if (e < u.lod.z) { L = 2u; } else if (e < u.lod.w) { L = 3u; }
  if (hero) { L = select(6u,5u,e < u.lod2.x); }
  let k = atomicAdd(&cnt[2u+L],1u); if (k < u.slots.y) { vis[L*u.slots.y+k] = i; }` },

  drawargs: { b: ['u','cnt','args'], wg: 1, src: `
  for (var L = 0u; L < 8u; L++) { args[16u+L*5u+1u] = min(atomicLoad(&cnt[2u+L]),u.slots.y); }` },

  footFind: { b: ['u','pq','ext','sphT','rel','num','cnt','foot','slotOwner'], wg: 64, pre: sphereWorld, src: `
  if (id.x >= num[0]) { return; } let i = rel[id.x]; let b = pq[i]; var touch = false; var near = false;
  for (var k = 0u; k < 2u; k++) { if (u.feet[k].p.w > 0.5 && distance(b.p.xyz,u.feet[k].p.xyz) < 0.3+0.16*b.p.w) { near = true; } }
  if (!near) { return; } let va = atomicLoad(&ext[i].flags) & 3u;
  for (var s = 0u; s < SPH; s++) { let c = sph(i,s,b,va,ext[i].sq); for (var k = 0u; k < 2u; k++) { let F = u.feet[k]; if (F.p.w < 0.5) { continue; } let l = qrot(qinv(F.q), c.xyz-F.p.xyz);
    if (abs(l.x) < 0.045+c.w*0.8 && abs(l.z) < 0.13+c.w*0.8 && l.y+c.w > 0.004 && l.y-c.w < 0.05) { touch = true; } } }
  if (!touch) { return; }
  if (ext[i].slot == 0u) { let k = atomicAdd(&cnt[11],1u); let sl = k % u.slots.x; let old = slotOwner[sl]; if (old != 0u) { if (ext[old-1u].slot == ((sl+1u))) { ext[old-1u].slot = 0u; ext[old-1u].sq = 0u; } } slotOwner[sl] = i+1u; ext[i].slot = (sl+1u) | 0x80000000u; }
  let k = atomicAdd(&cnt[10],1u); if (k < 128u) { footL[k] = i; }` },
  footArgs: { b: ['cnt','args'], wg: 1, src: `let n = min(atomicLoad(&cnt[10]),128u); args[8] = n*${LAT / 64}u; args[9] = 1u; args[10] = 1u; args[12] = n; args[13] = 1u; args[14] = 1u;` },

  latInit: { b: ['ext','foot','lat'], wg: 64, src: `let i = footL[id.x/LAT]; let s = ext[i].slot; if ((s & 0x80000000u) != 0u) { lat[((s & 0x7fffffffu)-1u)*LAT + id.x%LAT] = vec4f(0.0); }` },
  latInit2: { b: ['ext','foot'], wg: 1, src: `let i = footL[id.x]; ext[i].slot = ext[i].slot & 0x7fffffffu;` },

  deform: { b: ['u','pq','ext','foot','lat','geo','sole','cnt'], wg: 64, pre: `
  fn rest(va: u32, a: u32, t: u32) -> vec3f { return geo[va*16384u + ((a*127u+15u)/31u)*64u + t*4u].xyz; }`, src: `
  let k = id.x/LAT; let li = id.x%LAT; let i = footL[k]; let sl = (ext[i].slot-1u)*LAT; let b = pq[i]; let va = atomicLoad(&ext[i].flags) & 3u;
  let a = li/LATT; let t = li%LATT; let S = b.p.w;
  var ymin = 1e9; var ymax = -1e9; var rmin = 1e9; var rmax = -1e9; var C = vec3f(0.0); var rC = vec3f(0.0);
  for (var j = 0u; j < LATT; j++) { let r = rest(va,a,j); let q0 = qrot(b.q,r)*S; let q1 = qrot(b.q,r+lat[sl+a*LATT+j].xyz)*S; ymin = min(ymin,q1.y); ymax = max(ymax,q1.y); rmin = min(rmin,q0.y); rmax = max(rmax,q0.y); C += q1; rC += q0; }
  C /= f32(LATT); rC /= f32(LATT);
  let r0 = rest(va,a,t); let L = lat[sl+li]; let w0 = qrot(b.q,r0)*S; var p = qrot(b.q, r0+L.xyz)*S; let y0 = p.y; let H = max(rmax-rmin,0.002);
  let rank = clamp((w0.y-rmin)/H,0.0,1.0); var pressed = 0.0;
  for (var f = 0u; f < 2u; f++) { let F = u.feet[f]; if (F.p.w < 0.5) { continue; }
    let l = qrot(qinv(F.q), b.p.xyz + p - F.p.xyz); let gx = i32(floor((0.05-l.x)/0.1*48.0)); let gz = i32(floor((0.14-l.z)/0.28*144.0));
    if (gx < 0 || gz < 0 || gx >= 48 || gz >= 144) { continue; } let h = sole[gz*48+gx]; if (h > 1.0) { continue; }
    if (l.y > h && l.y < h + 0.16) { let ty = p.y - (l.y - h); let lim = ymin + (0.05 + 0.13*rank)*H; p.y = min(p.y, max(ty, lim)); pressed = 1.0; } }
  let c = clamp(1.0-(ymax-ymin)/H,0.0,1.0);
  // what is squeezed down has to go sideways
  let a0 = max(a,1u)-1u; let a1 = min(a+1u,LATU-1u); var ax = qrot(b.q, rest(va,a1,t)-rest(va,a0,t)+rest(va,a1,(t+8u)%16u)-rest(va,a0,(t+8u)%16u)); ax.y = 0.0; let al = length(ax);
  if (al > 1e-5) { let side = vec3f(ax.z,0.0,-ax.x)/al; let xl = dot(w0-rC,side); let xn = dot(p-rC,side); let tg = xl*(1.0+0.8*c); if (abs(tg) > abs(xn)) { p += side*(tg-xn)*0.35; }
    let xo = select(0.0, 0.10*H*c, abs(xl) < 1.0); p += ax/al*0.0*xo; }
  var D = qrot(qinv(b.q), p)/S - r0; 
  // the skin drags its neighbours down with it
  if (pressed < 0.5) { let na = (lat[sl+a0*LATT+t].xyz + lat[sl+a1*LATT+t].xyz + lat[sl+a*LATT+(t+1u)%16u].xyz + lat[sl+a*LATT+(t+15u)%16u].xyz)*0.25; if (dot(na,na) > dot(D,D)) { D = mix(D,na,0.16); } }
  let burst = max(L.w, smoothstep(0.34,0.72,c));
  lat[sl+li] = vec4f(D, burst); atomicAdd(&cnt[12], u32(clamp((y0-p.y)*200000.0,0.0,20000.0)));` },

  squash: { b: ['pq','ext','foot','lat','geo'], wg: 1, pre: `
  fn rest(va: u32, a: u32, t: u32) -> vec3f { return geo[va*16384u + ((a*127u+15u)/31u)*64u + t*4u].xyz; }`, src: `
  let i = footL[id.x]; let sl = (ext[i].slot-1u)*LAT; let b = pq[i]; let va = atomicLoad(&ext[i].flags) & 3u; var o = 0u; let us = array<u32,6>(6u,10u,15u,19u,23u,28u);
  for (var s = 0u; s < SPH; s++) { let a = us[s]; var y0 = 1e9; var y1 = -1e9; var r0 = 1e9; var r1 = -1e9;
    for (var j = 0u; j < LATT; j++) { let r = rest(va,a,j); let q0 = qrot(b.q,r).y; let q1 = qrot(b.q,r+lat[sl+a*LATT+j].xyz).y; y0 = min(y0,q1); y1 = max(y1,q1); r0 = min(r0,q0); r1 = max(r1,q0); }
    let c = clamp(1.0-(y1-y0)/max(r1-r0,1e-4),0.0,1.0); let v = max(u32(c*31.0),(ext[i].sq >> (s*5u)) & 31u); o |= v << (s*5u); }
  ext[i].sq = o;` },

  pick1: { b: ['u','pq','ext','sphT','cnt'], wg: 128, pre: sphereWorld + pickFn(), src: `
  let i = id.x + id.y*u32(u.nc.x)*128u; if (i >= u.N) { return; } let t = pickT(i); if (t < 90.0) { atomicMin(&cnt[13], u32(t*100000.0)); }` },
  pick2: { b: ['u','pq','ext','sphT','cnt'], wg: 128, pre: sphereWorld + pickFn(), src: `
  let i = id.x + id.y*u32(u.nc.x)*128u; if (i >= u.N) { return; } let t = pickT(i); if (t < 90.0 && u32(t*100000.0) == atomicLoad(&cnt[13])) { atomicStore(&cnt[14], i+1u); }` },

  probe: { b: ['u','hfB','cnt','probe'], wg: 1, src: `
  let P = u.pl.xyz;
  let a = hfCell(P.xz); probe[0] = hfB[u32(a.y)*HF+u32(a.x)].y; let b = hfCell(u.feet[0].p.xz); probe[1] = hfB[u32(b.y)*HF+u32(b.x)].y; let c = hfCell(u.feet[1].p.xz); probe[2] = hfB[u32(c.y)*HF+u32(c.x)].y;
  let e = hfCell(u.cam.xz); probe[3] = hfB[u32(e.y)*HF+u32(e.x)].y;
  var rs = 0.0; var rn = 0.0; for (var k = 0u; k < 12u; k++) { let an = f32(k)*0.5236; let q = P.xz + vec2f(cos(an),sin(an))*(0.75+0.25*f32(k&1u)); if (abs(q.x-u.pit.x) < u.pit.y && abs(q.y-u.pit.z) < u.pit.w) { let g = hfCell(q); rs += hfB[u32(g.y)*HF+u32(g.x)].y; rn += 1.0; } }
  probe[4] = select(probe[0], rs/max(rn,1.0), rn > 0.0);
  for (var k = 0u; k < 16u; k++) { probe[16u+k] = f32(atomicLoad(&cnt[k])); } probe[15] = f32(atomicLoad(&cnt[14])); probe[14] = f32(atomicLoad(&cnt[13]))/100000.0;` },
};
function pickFn() { return `
  fn pickT(i: u32) -> f32 { let b = pq[i]; let f = atomicLoad(&ext[i].flags); if ((f & LIVE) == 0u || (f & HELD) != 0u) { return 99.0; }
    let c = b.p.xyz - u.ro.xyz; let tc = dot(c,u.rd.xyz); if (tc < -0.3 || tc > u.rd.w+0.3*b.p.w) { return 99.0; } let off = c - u.rd.xyz*tc; if (dot(off,off) > 0.03*b.p.w*b.p.w) { return 99.0; }
    var best = 99.0; for (var s = 0u; s < SPH; s++) { let o = sph(i,s,b,f&3u,ext[i].sq); let e = o.xyz-u.ro.xyz; let t = dot(e,u.rd.xyz); let h2 = o.w*o.w*1.1 - (dot(e,e)-t*t); if (h2 > 0.0) { let q = t - sqrt(h2); if (q > 0.0 && q < u.rd.w) { best = min(best,q); } } }
    return best; }`; }

export class Sim {
  constructor(device, opts) {
    this.d = device; this.CAP = opts.cap; this.REL = opts.rel; this.SLOTS = opts.slots; this.VIS = opts.vis;
    const S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    const mk = (n, bytes, extra = 0) => device.createBuffer({ label: n, size: Math.ceil(bytes / 16) * 16, usage: S | extra });
    const C = this.CAP, R = this.REL;
    this.b = {
      u: device.createBuffer({ size: 2048, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
      pq: mk('pq', C * 32), vw: mk('vw', C * 32), ext: mk('ext', C * 16), sphT: mk('sphT', 4 * SPH * 16),
      rel: mk('rel', R * 4), act: mk('act', R * 4), cnt: mk('cnt', 64), args: mk('args', 256, GPUBufferUsage.INDIRECT), num: mk('num', 16),
      cells: mk('cells', (CELLS + 1) * 4), sum: mk('sum', (65536 + 1024) * 4), sphC: mk('sphC', R * SPH * 4), srt: mk('srt', R * SPH * 16), srtId: mk('srtId', R * SPH * 4),
      dlt: mk('dlt', R * 48), hfA: mk('hfA', HF * HF * 4), hfB: mk('hfB', HF * HF * 8), mask: mk('mask', 16384), vis: mk('vis', this.VIS * 8 * 4),
      geo: mk('geo', opts.geo.byteLength), lat: mk('lat', this.SLOTS * LAT * 16), slotOwner: mk('slotOwner', this.SLOTS * 4), foot: mk('foot', 512),
      sole: mk('sole', opts.sole.byteLength), probe: mk('probe', 128),
    };
    this.b.cellsP = this.b.cells;
    device.queue.writeBuffer(this.b.geo, 0, opts.geo); device.queue.writeBuffer(this.b.sole, 0, opts.sole); device.queue.writeBuffer(this.b.sphT, 0, opts.spheres);
    this.indirect = new Uint32Array(64);   // draw args mirrored at args[16..]
    this.U = new ArrayBuffer(2048); this.f = new Float32Array(this.U); this.i = new Uint32Array(this.U);
    this.N = 0; this.head = 0; this.frame = 0; this.queue = []; this.probe = new Float32Array(32); this.stage = []; this.Rmax = 0.0235; this.clock = 0; this.rate = 0; this.acc = 0;
    this.live = 0; this.relax = 0.5; this.push = 0;
  }
  async init(progress) {
    const names = Object.keys(passes); this.p = {}; let done = 0;
    await Promise.all(names.map(async n => {
      const s = passes[n]; let code = header; s.b.forEach((k, i) => { code += `@group(0) @binding(${i}) ${decl[k]}\n`; });
      if (!s.b.includes('u')) code = code.replace(/fn (groundAt|hfIn|hfCell|mCell)[^\n]*\n/g, '');
      code += (s.pre || '') + `\n@compute @workgroup_size(${s.wg}) fn main(@builtin(global_invocation_id) id: vec3u) {${s.src}\n}`;
      const module = this.d.createShaderModule({ label: n, code });
      const pipe = await this.d.createComputePipelineAsync({ label: n, layout: 'auto', compute: { module, entryPoint: 'main' } });
      // 'auto' drops unused bindings, so every listed one must be used
      this.p[n] = { pipe, bg: this.d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: s.b.map((k, i) => ({ binding: i, resource: { buffer: this.b[k] } })) }) };
      progress && progress(++done / names.length);
    }));
    this.reset();
  }
  reset() { // drain everything
    const e = this.d.createCommandEncoder(); for (const k of ['cnt', 'hfA', 'hfB', 'slotOwner', 'ext']) e.clearBuffer(this.b[k]); this.d.queue.submit([e.finish()]);
    this.N = 4; this.head = 0; this.live = 0; this.queue = []; this.Rmax = 0.0235; this.wake = 0; this.needGround = 3;
  }
  // bytes offsets in U (vec4 index)
  set(vec, ...v) { this.f.set(v, vec * 4); }
  order(count, size, seconds) { this.queue.push({ left: count, count, size, rate: count / seconds, acc: 0, seed: (Math.random() * 1e9) | 0 }); this.Rmax = Math.max(this.Rmax, 0.0235 * size * 1.1); }
  get pending() { return this.queue.reduce((a, q) => a + q.left, 0); }
  write(id, pos, scale, q, vel, spin, flags) { // CPU control of a single banana (the one in your hand)
    this.d.queue.writeBuffer(this.b.pq, id * 32, new Float32Array([pos.x, pos.y, pos.z, scale, q.x, q.y, q.z, q.w]));
    if (vel) this.d.queue.writeBuffer(this.b.vw, id * 32, new Float32Array([vel.x, vel.y, vel.z, 0, spin.x, spin.y, spin.z, 0]));
    if (flags !== undefined) this.d.queue.writeBuffer(this.b.ext, id * 16 + 12, new Uint32Array([flags]));
  }
  writePeel(id, peel) { this.d.queue.writeBuffer(this.b.ext, id * 16, new Uint32Array([peel >>> 0])); }
  async read(id) { // one-off read of a banana
    const r = this.d.createBuffer({ size: 48, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); const e = this.d.createCommandEncoder();
    e.copyBufferToBuffer(this.b.pq, id * 32, r, 0, 32); e.copyBufferToBuffer(this.b.ext, id * 16, r, 32, 16); this.d.queue.submit([e.finish()]);
    await r.mapAsync(GPUMapMode.READ); const a = r.getMappedRange().slice(0); r.destroy(); const f = new Float32Array(a), u = new Uint32Array(a);
    return { p: f.slice(0, 3), s: f[3], q: f.slice(4, 8), peel: u[8], sq: u[9], slot: u[10], flags: u[11] };
  }
  step(dtFrame, st) {
    const { f, i, d } = this, busy = this.probe[17]; if (this.queue.length) this.rained = this.clock; this.coarse = this.clock - (this.rained ?? -9) < 3 && busy > (this.coarse ? 15000 : 30000); const H = this.H = 1 / 240; this.frame++; this.clock += dtFrame;
    this.acc = Math.min(this.acc + dtFrame, H * 4.01); let sub = 0; while (this.acc >= H) { this.acc -= H; sub++; }
    if (st.forceSub !== undefined) sub = st.forceSub;
    // rain
    const batches = [];
    for (const q of this.queue) { q.acc += q.rate * sub * H; let n = Math.min(q.left, Math.floor(q.acc)); n = Math.min(n, 60000); if (n > 0) { q.acc -= n; q.left -= n; batches.push([this.head, n, q.size, q.seed]); this.head = (this.head + n) % (this.CAP - 4); this.live = Math.min(this.CAP - 4, this.live + n); this.N = this.live + 4; } }
    this.queue = this.queue.filter(q => q.left > 0);
    const cell = this.Rmax * 2;
    f[0] = H; f[1] = this.clock; i[2] = this.N; i[3] = this.frame;
    const P = st.pit; this.set(1, P.cx, P.hx, P.cz, P.hz); this.set(2, P.d, this.Rmax, cell, 1 / cell); this.set(3, ...st.yard);
    const hc = 56 / HF; this.set(4, -28, -46, 1 / hc, hc);
    this.set(5, st.player.x, st.player.y, st.player.z, st.wake); this.set(6, ...st.desk[0], 0); this.set(7, ...st.desk[1], 0);
    let o = 8; for (let k = 0; k < 8; k++) { const c = st.caps[k]; if (c) { this.set(o, ...c.a, c.r); this.set(o + 1, ...c.b, c.foot ? 1 : 0); this.set(o + 2, ...c.v, 0); } else f.fill(0, o * 4, o * 4 + 12); o += 3; }
    for (let k = 0; k < 2; k++) { const F = st.feet[k]; this.set(o, F.p.x, F.p.y, F.p.z, F.on ? 1 : 0); this.set(o + 1, F.q.x, F.q.y, F.q.z, F.q.w); this.set(o + 2, 0, 0, 0, 0); o += 3; }
    const oSpawn = o; o += 2;
    this.set(o++, ...st.ray.o, 0); this.set(o++, ...st.ray.d, st.reach); this.set(o++, ...st.cam, 0); this.set(o++, ...st.lod); this.set(o++, st.heroNear, 0, st.lodScale, 0);
    f.set(st.planes, o * 4); o += 6; f.set(st.sun, o * 4); o += 3;
    i.set([this.SLOTS, this.VIS, this.REL, 0], o * 4); o++;
    const groups = Math.max(1, Math.ceil(this.N / 128)), gx = Math.min(groups, 32768), gy = Math.ceil(groups / 32768); this.set(o, gx, gy, this.coarse ? .27 : this.relax, 0); const g = st.grow; this.set(o + 1, ...(g ? g.box : [0, 0, 0, 0])); this.set(o + 2, g ? 1 : 0, st.sink || 0, this.needGround || this.frame < 6 ? 1 : 0, this.coarse ? 1 : 0);
    // spawn batches need their own uniforms, so each is its own submit
    for (const [start, n, size, seed] of batches) { i.set([start, n, seed + this.frame, this.CAP], oSpawn * 4); this.set(oSpawn + 1, size, st.sky, Math.max(0.3, 6.5 * dtFrame * 1.3), 6.5); d.queue.writeBuffer(this.b.u, 0, this.U); const e = d.createCommandEncoder(); const p = e.beginComputePass(); this.run(p, 'spawn', Math.ceil(n / 64)); p.end(); d.queue.submit([e.finish()]); }
    d.queue.writeBuffer(this.b.u, 0, this.U);
    const e = d.createCommandEncoder(); e.clearBuffer(this.b.cnt, 0, 44);
    const p = e.beginComputePass(this.timer(e)); const ind = (n, off) => { p.setPipeline(this.p[n].pipe); p.setBindGroup(0, this.p[n].bg); p.dispatchWorkgroupsIndirect(this.b.args, off); };
    if (this.needGround) { this.needGround--; this.run(p, 'hfClear', HF * HF / 256); for (let k = 0; k < 12; k++) this.run(p, 'hfBlur', HF * HF / 64); }
    if (this.N) {
      this.run(p, 'classify', gx, gy); this.run(p, 'mkargs', 1);
      for (let s = 0; s < sub; s++) {
        this.run(p, 'clear', CELLS / 256); ind('count', 0); this.run(p, 'sum1', 1024); this.run(p, 'sum2', 16); this.run(p, 'sum3', 1); this.run(p, 'sum4', 16); this.run(p, 'sum5', 1024);
        ind('scatter', 0); ind('solve', 12); ind('integrate', 12);
      }
      if (st.feet[0].on || st.feet[1].on) { ind('footFind', 0); this.run(p, 'footArgs', 1); ind('latInit', 32); ind('latInit2', 48); ind('deform', 32); ind('deform', 32); ind('squash', 48); }
      this.run(p, 'hfClear', HF * HF / 256); ind('hfSplat', 0); this.run(p, 'hfBlur', HF * HF / 64);
      this.run(p, 'cull', gx, gy);
    }
    this.run(p, 'drawargs', 1);
    p.end();
    if (st.pick) { this.d.queue.submit([e.finish()]); this.d.queue.writeBuffer(this.b.cnt, 52, new Uint32Array([0xffffffff, 0])); const e2 = d.createCommandEncoder(); const p2 = e2.beginComputePass(); if (this.N) { this.run(p2, 'pick1', gx, gy); this.run(p2, 'pick2', gx, gy); } this.run(p2, 'probe', 1); p2.end(); this.readback(e2); d.queue.submit([e2.finish()]); }
    else { const p2 = e.beginComputePass(); this.run(p2, 'probe', 1); p2.end(); this.readback(e); d.queue.submit([e.finish()]); }
    this.afterSubmit(); this.sub = sub;
  }
  timer() { // optional GPU timing, only while the readout is open
    this.tw = null; if (!this.timing || !this.d.features.has('timestamp-query') || this.tBusy) return undefined;
    if (!this.qs) { this.qs = this.d.createQuerySet({ type: 'timestamp', count: 2 }); this.qr = this.d.createBuffer({ size: 256, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }); this.qm = this.d.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); }
    this.tw = true; return { timestampWrites: { querySet: this.qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } };
  }
  run(p, n, x, y = 1) { p.setPipeline(this.p[n].pipe); p.setBindGroup(0, this.p[n].bg); p.dispatchWorkgroups(x, y); }
  readback(e) { // never waits: uses whichever staging buffer is free
    let s = this.stage.find(s => !s.busy); if (!s) { if (this.stage.length > 4) return; s = { buf: this.d.createBuffer({ size: 128, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }) }; this.stage.push(s); }
    s.busy = true; e.copyBufferToBuffer(this.b.probe, 0, s.buf, 0, 128); this.toMap = s;
  }
  afterSubmit() { if (this.tw) { this.tBusy = true; const e = this.d.createCommandEncoder(); e.resolveQuerySet(this.qs, 0, 2, this.qr, 0); e.copyBufferToBuffer(this.qr, 0, this.qm, 0, 16); this.d.queue.submit([e.finish()]); this.qm.mapAsync(1).then(() => { const a = new BigUint64Array(this.qm.getMappedRange()); const ms = Number(a[1] - a[0]) / 1e6; this.ms = (this.ms || ms) * .9 + ms * .1; this.qm.unmap(); this.tBusy = false; }); }
    const s = this.toMap; if (!s) return; this.toMap = null; s.buf.mapAsync(GPUMapMode.READ).then(() => { this.probe.set(new Float32Array(s.buf.getMappedRange())); s.buf.unmap(); s.busy = false; this.fresh = true; this.squishE = (this.squishE || 0) + this.probe[28]; }).catch(() => { s.busy = false; }); }
}
