// The character: head + body morph evaluation, skeleton, eyes and teeth. Everything is in centimetres, y up, feet at 0.
import * as THREE from '../lib/three.module.js';

const EPS = 1e-4;
const add = (P, M, k, w, n) => { const o = k * n * 3; for (let i = 0, e = n * 3; i < e; i++) P[i] += w * M[o + i]; };

export function normalsOf(P, I, N) {
  N.fill(0);
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ax = P[a], ay = P[a + 1], az = P[a + 2], ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az, vx = P[c] - ax, vy = P[c + 1] - ay, vz = P[c + 2] - az;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z;
  }
  for (let i = 0; i < N.length; i += 3) { const l = 1 / (Math.hypot(N[i], N[i + 1], N[i + 2]) || 1); N[i] *= l; N[i + 1] *= l; N[i + 2] *= l; }
  return N;
}

export class Character {
  constructor(H, B) {
    this.H = H; this.B = B; const m = H.meta, NS = this.NS = m.NS, K = this.K = m.K, nr = H.rv.length;
    this.semKeys = m.sliders.map(s => s.k); this.exIdx = Object.fromEntries(m.ex.map((n, i) => [n, i])); this.bodyKeys = B.meta.sliders.map(s => s.k);
    this.pIdx = Object.fromEntries(B.meta.params.map((n, i) => [n, i])); this.jIdx = Object.fromEntries(B.meta.joints.map((n, i) => [n, i])); this.poseNames = Object.keys(B.meta.poses);
    this.state = { id: new Float32Array(100), sem: {}, ex: new Float32Array(m.ex.length), body: {}, hand: new Float32Array(5), skel: {}, pose: { relaxed: 1 }, extra: {}, gaze: [0, 0], pupil: .32, eyeR: 1, scale: 1 };
    // working arrays
    this.Pn = new Float32Array(NS * 3); this.Pe = new Float32Array(NS * 3); this.Ps = new Float32Array(m.nsub * 3); this.Ns = new Float32Array(m.nsub * 3); this.Bv = new Float32Array(B.base.length); this.Bn = new Float32Array(B.base.length); this.Br = new Float32Array(B.base.length);
    this.neckN = new Float32Array(K * 3);
    this.gidx = new Uint32Array(H.idx.length); for (let i = 0; i < H.idx.length; i++) this.gidx[i] = H.rv[H.idx[i]];       // same triangles, un-split vertices
    this.Pr = new Float32Array(nr * 3); this.Nr = new Float32Array(nr * 3);
    // neutral positions for the texture bake
    H.neutralR = new Float32Array(nr * 3); const S0 = new Float32Array(m.nsub * 3); this.subdivide(H.ict, S0); this.neutralS = S0; for (let i = 0; i < nr; i++) for (let k = 0; k < 3; k++) H.neutralR[i * 3 + k] = S0[H.rv[i] * 3 + k];
    // --- geometry
    const g = this.headGeo = new THREE.BufferGeometry(), dyn = (a, n) => { const b = new THREE.BufferAttribute(a, n); b.setUsage(THREE.DynamicDrawUsage); return b; };
    g.setAttribute('position', dyn(this.Pr, 3)); g.setAttribute('normal', dyn(this.Nr, 3));
    const uv = new Float32Array(nr * 2), ji = new Uint8Array(nr * 4), jw = new Uint8Array(nr * 4), aux = new Float32Array(nr * 4);
    for (let i = 0; i < nr; i++) { const s = H.rv[i]; uv[i * 2] = H.uv[i * 2] / 65535; uv[i * 2 + 1] = 1 - H.uv[i * 2 + 1] / 65535; for (let k = 0; k < 4; k++) { ji[i * 4 + k] = H.ji[s * 4 + k]; jw[i * 4 + k] = H.jw[s * 4 + k]; } aux[i * 4] = H.ao[s] / 255; aux[i * 4 + 1] = H.thick[s] / 255; aux[i * 4 + 2] = H.fade[s] / 255; const x = Math.abs(S0[s * 3]), y = S0[s * 3 + 1], z = S0[s * 3 + 2]; aux[i * 4 + 3] = x > 6.1 && y > 154.5 && y < 163.5 && z < 6 ? Math.min(1, (x - 6.1) / .5) : x < 2 && y > 157 && y < 160 && z > 12 ? .45 : 0; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('ji', new THREE.BufferAttribute(ji, 4)); g.setAttribute('jw', new THREE.BufferAttribute(jw, 4, true)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 4)); g.setIndex(new THREE.BufferAttribute(H.idx, 1));
    let o = 0; m.groups.forEach((n, i) => { g.addGroup(o, n, i); o += n; });
    const b = this.bodyGeo = new THREE.BufferGeometry(), nb = B.base.length / 3; b.setAttribute('position', dyn(this.Br, 3)); b.setAttribute('normal', dyn(this.Bn, 3)); b.setAttribute('ji', new THREE.BufferAttribute(B.ji, 4)); b.setAttribute('jw', new THREE.BufferAttribute(B.jw, 4, true));
    const ba = new Float32Array(nb * 4), bu = new Float32Array(nb * 2); for (let i = 0; i < nb; i++) { ba[i * 4] = B.ao[i] / 255; ba[i * 4 + 1] = 1; ba[i * 4 + 2] = 1; ba[i * 4 + 3] = B.red[i] / 255; bu[i * 2] = B.uv[i * 2] / 65535; bu[i * 2 + 1] = B.uv[i * 2 + 1] / 65535; }
    b.setAttribute('aux', new THREE.BufferAttribute(ba, 4)); b.setAttribute('uv', new THREE.BufferAttribute(bu, 2)); b.setIndex(new THREE.BufferAttribute(new Uint16Array(B.faces), 1));
    // teeth and gums
    const nt = H.mouthG.length; this.Tp = new Float32Array(nt * 3); this.Tn = new Float32Array(nt * 3); const t = this.teethGeo = new THREE.BufferGeometry(); t.setAttribute('position', dyn(this.Tp, 3)); t.setAttribute('normal', dyn(this.Tn, 3)); t.setAttribute('uv', new THREE.BufferAttribute(H.mouthU, 2)); t.setAttribute('part', new THREE.BufferAttribute(Float32Array.from(H.mouthG, g => g >> 7), 1)); t.setIndex(new THREE.BufferAttribute(H.mouthI, 1));
    // tear line
    const nl = H.lacV.length; this.Lp = new Float32Array(nl * 3); this.Ln = new Float32Array(nl * 3); const l = this.lacGeo = new THREE.BufferGeometry(); l.setAttribute('position', dyn(this.Lp, 3)); l.setAttribute('normal', dyn(this.Ln, 3)); l.setAttribute('uv', new THREE.BufferAttribute(H.lacU, 2)); l.setIndex(new THREE.BufferAttribute(H.lacI, 1));
    this.eyeGeo = eyeGeometry();
    for (const q of [g, b, t, l]) q.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 90, 0), 400);
    // --- bones
    this.boneData = new Float32Array(127 * 3 * 4); this.boneTex = new THREE.DataTexture(this.boneData, 3, 127, THREE.RGBAFormat, THREE.FloatType); this.boneTex.minFilter = this.boneTex.magFilter = THREE.NearestFilter;
    this.jT = new Float32Array(127 * 3); this.jQ = new Float32Array(127 * 4); this.jS = new Float32Array(127); this.headM = new THREE.Matrix4(); this.eyes = m.eyes.map(e => ({ ...e, pos: new THREE.Vector3(), rad: e.r, M: new THREE.Matrix4(), R: new THREE.Matrix4(), loop: [] }));
    this.findLoops();
    { // where the lips meet no light gets in: marked with a negative value in the translucency channel
      const L = this.lipLoop, S = this.neutralS, a = this.headGeo.attributes.aux.array; for (let i = 0; i < nr; i++) { const v = H.rv[i] * 3, x = S[v], y = S[v + 1], z = S[v + 2]; if (y < 153 || y > 158.6 || Math.abs(x) > 4 || z < 8) continue; let d = 9; for (const q of L) { const e = (S[q * 3] - x) ** 2 + ((S[q * 3 + 1] - y) * 1.25) ** 2 + (S[q * 3 + 2] - z) ** 2; if (e < d) d = e; } const k = Math.exp(-d / .035); if (k > .02) a[i * 4 + 3] = -k; }
    }
    this.footRest = null; this.version = 0;
  }

  subdivide(P, out) { const { Sp, Si, Sx } = this.H; for (let i = 0, n = Sp.length - 1; i < n; i++) { let x = 0, y = 0, z = 0; for (let k = Sp[i], e = Sp[i + 1]; k < e; k++) { const a = Si[k] * 3, w = Sx[k]; x += P[a] * w; y += P[a + 1] * w; z += P[a + 2] * w; } out[i * 3] = x; out[i * 3 + 1] = y; out[i * 3 + 2] = z; } }

  // lid margins and the inner lip line, found where the skin meets the eye sockets / mouth
  findLoops() {
    const H = this.H, g = H.meta.groups, n = H.meta.nsub, flag = new Uint8Array(n); let o = 0; g.forEach((c, i) => { const bit = [1, 1, 2, 4][i]; for (let k = 0; k < c; k++) flag[this.gidx[o + k]] |= bit; o += c; });
    const S = this.neutralS, L = [[], []], lip = [];
    for (let i = 0; i < n; i++) { if ((flag[i] & 5) === 5) L[S[i * 3] > 0 ? 0 : 1].push(i); if ((flag[i] & 3) === 3) lip.push(i); }
    const order = (a) => { let cx = 0, cy = 0; for (const i of a) { cx += S[i * 3]; cy += S[i * 3 + 1]; } cx /= a.length; cy /= a.length; return a.map(i => [Math.atan2(S[i * 3 + 1] - cy, S[i * 3] - cx), i]).sort((x, y) => x[0] - y[0]).map(x => x[1]); };
    this.lidLoop = L.map(order); this.lipLoop = order(lip); this.flag = flag;
  }

  // ---- shape ----
  updateBody() {
    const { B, state: s, Bv } = this, n = B.base.length / 3; Bv.set(B.base);
    this.bodyKeys.forEach((k, i) => { const w = s.body[k] || 0; if (Math.abs(w) > EPS) add(Bv, B.sem, i, w, n); });
    for (let i = 0; i < 5; i++) if (Math.abs(s.hand[i]) > EPS) add(Bv, B.hand, i, s.hand[i], n);
    for (const k in s.pose) { const i = this.poseNames.indexOf(k); if (i >= 0 && s.pose[k] > EPS) add(Bv, B.pose, i, s.pose[k], n); }
    normalsOf(Bv, B.allf, this.Bn);
    for (let i = 0; i < Bv.length; i++) this.Br[i] = Bv[i] + B.sink[i];
    this.bodyGeo.attributes.position.needsUpdate = this.bodyGeo.attributes.normal.needsUpdate = true;
    // neck target
    const { neckW, neckT, neckB } = this.H, T = this.neckT_ || (this.neckT_ = new Float32Array(this.K * 3)), N = this.neckN;
    for (let i = 0; i < this.K; i++) if (neckW[i] > 0) for (let c = 0; c < 3; c++) { let v = 0, q = 0; for (let k = 0; k < 3; k++) { const j = neckT[i * 3 + k] * 3 + c, w = neckB[i * 3 + k]; v += w * Bv[j]; q += w * this.Bn[j]; } T[i * 3 + c] = v; N[i * 3 + c] = q; }
  }
  updateIdentity() {
    const { H, state: s, Pn, NS } = this; Pn.set(H.ict);
    for (let i = 0; i < 100; i++) if (Math.abs(s.id[i]) > EPS) add(Pn, H.id, i, s.id[i], NS);
    this.semKeys.forEach((k, i) => { const w = s.sem[k] || 0; if (Math.abs(w) > EPS) add(Pn, H.sem, i, w, NS); });
    this.eyes.forEach(e => { const d = [0, 0, 0, 0]; for (let i = 0; i < 100; i++) for (let c = 0; c < 4; c++) d[c] += s.id[i] * e.id[i][c]; this.semKeys.forEach((k, i) => { const w = s.sem[k] || 0; if (w) for (let c = 0; c < 4; c++) d[c] += w * e.sem[i][c]; }); e.pos.set(e.c[0] + d[0], e.c[1] + d[1], e.c[2] + d[2]); e.rad = e.r + d[3]; });
    this.teethId = ['up', 'lo'].map(k => { const t = H.meta.teeth[k], M = new Float64Array(12); const ac = (A, w) => { for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) M[r * 3 + c] += w * A[r][c]; }; for (let i = 0; i < 100; i++) if (s.id[i]) ac(t.id[i], s.id[i]); this.semKeys.forEach((q, i) => { const w = s.sem[q] || 0; if (w) ac(t.sem[i], w); }); return M; });
    this.version++;
  }
  updateHead() {
    const { H, state: s, Pn, Pe, NS, K, Ps, Ns } = this; Pe.set(Pn); const ex = s.ex;
    for (let i = 0; i < ex.length; i++) if (Math.abs(ex[i]) > EPS) add(Pe, H.ex, i, ex[i], NS);
    const { neckW, noff } = H, T = this.neckT_; for (let i = 0; i < K; i++) { const w = neckW[i]; if (w > 0) for (let c = 0; c < 3; c++) { const j = i * 3 + c; Pe[j] = Pe[j] * (1 - w) + T[j] * w + noff[j]; } }
    this.subdivide(Pe, Ps); normalsOf(Ps, this.gidx, Ns);
    const { Pr, Nr } = this, rv = H.rv, fd = H.fade, { Sp, Si, Sx } = H, NN = this.neckN;
    for (let i = 0, n = rv.length; i < n; i++) { const a = rv[i] * 3, b = i * 3; Pr[b] = Ps[a]; Pr[b + 1] = Ps[a + 1]; Pr[b + 2] = Ps[a + 2]; Nr[b] = Ns[a]; Nr[b + 1] = Ns[a + 1]; Nr[b + 2] = Ns[a + 2];
      const f = fd[rv[i]]; if (f > 200) { const s_ = rv[i], w = (f - 200) / 55; let x = 0, y = 0, z = 0; for (let k = Sp[s_]; k < Sp[s_ + 1]; k++) { const q = Si[k] * 3, u = Sx[k]; x += NN[q] * u; y += NN[q + 1] * u; z += NN[q + 2] * u; } x = Nr[b] * (1 - w) + x * w; y = Nr[b + 1] * (1 - w) + y * w; z = Nr[b + 2] * (1 - w) + z * w; const l = 1 / (Math.hypot(x, y, z) || 1); Nr[b] = x * l; Nr[b + 1] = y * l; Nr[b + 2] = z * l; } }
    this.headGeo.attributes.position.needsUpdate = this.headGeo.attributes.normal.needsUpdate = true;
    // teeth
    const M = this.teethId.map(a => Float64Array.from(a)); ['up', 'lo'].forEach((k, q) => { const E = H.meta.teeth[k].ex; for (let i = 0; i < ex.length; i++) if (Math.abs(ex[i]) > EPS) for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) M[q][r * 3 + c] += ex[i] * E[i][r][c]; });
    const cu = H.meta.teeth.up.c, cl = H.meta.teeth.lo.c, P0 = H.mouthP, U = M[0], W = M[1];
    for (let i = 0; i < H.mouthG.length; i++) {
      const w = (H.mouthG[i] & 127) / 127, X = P0[i * 3], Y = P0[i * 3 + 1], Z = P0[i * 3 + 2], a = X - cu[0], b = Y - cu[1], c = Z - cu[2], d = X - cl[0], e = Y - cl[1], f = Z - cl[2];
      for (let k = 0; k < 3; k++) this.Tp[i * 3 + k] = P0[i * 3 + k] + (1 - w) * (a * U[k] + b * U[3 + k] + c * U[6 + k] + U[9 + k]) + w * (d * W[k] + e * W[3 + k] + f * W[6 + k] + W[9 + k]);
    }
    normalsOf(this.Tp, H.mouthI, this.Tn); this.teethGeo.attributes.position.needsUpdate = this.teethGeo.attributes.normal.needsUpdate = true;
    const lv = H.lacV; for (let i = 0; i < lv.length; i++) for (let c = 0; c < 3; c++) this.Lp[i * 3 + c] = Pe[lv[i] * 3 + c]; normalsOf(this.Lp, H.lacI, this.Ln); this.lacGeo.attributes.position.needsUpdate = this.lacGeo.attributes.normal.needsUpdate = true;
    // lid outlines for the eye shader (rest space)
    this.eyes.forEach((e, k) => { const L = this.lidLoop[k], n = L.length, out = e.loop; for (let i = 0; i < 24; i++) { const f = i / 24 * n, a = L[Math.floor(f)] * 3, b = L[(Math.floor(f) + 1) % n] * 3, t = f % 1; (out[i] || (out[i] = new THREE.Vector3())).set(Ps[a] * (1 - t) + Ps[b] * t, Ps[a + 1] * (1 - t) + Ps[b + 1] * t, Ps[a + 2] * (1 - t) + Ps[b + 2] * t); } });
  }

  // ---- skeleton ----
  updateBones() {
    const B = this.B, s = this.state, par = this.par_ || (this.par_ = new Float64Array(204)), jp = this.jp_ || (this.jp_ = new Float64Array(127 * 7)); par.fill(0); jp.fill(0);
    let tw = 0; for (const k in s.pose) { const w = s.pose[k]; tw += w; const p = B.meta.poses[k]; if (p && w > 0) for (const q in p) par[this.pIdx[q]] += p[q] * w; }
    for (const q in s.extra) par[this.pIdx[q]] += s.extra[q];
    for (const q in s.skel) if (this.pIdx[q] !== undefined) par[this.pIdx[q]] += s.skel[q];
    for (let i = 0; i < B.ptR.length; i++) jp[B.ptR[i]] += B.ptV[i] * par[B.ptC[i]];
    jp[this.jIdx.c_head * 7 + 6] += Math.log2(s.headScale || 1.13);
    const T = this.jT, Q = this.jQ, S = this.jS, q = [0, 0, 0, 0], v = [0, 0, 0];
    for (let j = 0; j < 127; j++) {
      const o = j * 7; eq(jp[o + 3], jp[o + 4], jp[o + 5], q); qm(B.jpre[j * 4], B.jpre[j * 4 + 1], B.jpre[j * 4 + 2], B.jpre[j * 4 + 3], q[0], q[1], q[2], q[3], q); const ls = Math.pow(2, jp[o + 6]), tx = jp[o] + B.joff[j * 3], ty = jp[o + 1] + B.joff[j * 3 + 1], tz = jp[o + 2] + B.joff[j * 3 + 2], p = B.jpar[j];
      if (p < 0) { T[j * 3] = tx; T[j * 3 + 1] = ty; T[j * 3 + 2] = tz; Q.set(q, j * 4); S[j] = ls; }
      else { qr(Q[p * 4], Q[p * 4 + 1], Q[p * 4 + 2], Q[p * 4 + 3], tx, ty, tz, v); for (let c = 0; c < 3; c++) T[j * 3 + c] = T[p * 3 + c] + S[p] * v[c]; qm(Q[p * 4], Q[p * 4 + 1], Q[p * 4 + 2], Q[p * 4 + 3], q[0], q[1], q[2], q[3], q); Q.set(q, j * 4); S[j] = S[p] * ls; }
    }
    // keep the lowest foot on the ground
    const ft = ['l_ball', 'r_ball', 'l_foot', 'r_foot'].map(n => this.jIdx[n]); if (!this.footRest) this.footRest = [2.6, 2.6, 7.4, 7.4];
    let dy = -1e9; ft.forEach((j, i) => { dy = Math.max(dy, this.footRest[i] * S[j] - T[j * 3 + 1]); }); if (s.pose.ready) dy = Math.max(dy, -1); const lift = (s.lift || 0) * S[this.jIdx.l_foot]; dy += lift; const G = s.scale || 1, D = this.boneData, e = [0, 0, 0]; this.dy = dy;
    for (let j = 0; j < 127; j++) {
      const I = B.ibind, o = j * 8; qr(Q[j * 4], Q[j * 4 + 1], Q[j * 4 + 2], Q[j * 4 + 3], I[o], I[o + 1], I[o + 2], v); const t0 = T[j * 3] + S[j] * v[0], t1 = T[j * 3 + 1] + S[j] * v[1] + dy, t2 = T[j * 3 + 2] + S[j] * v[2]; qm(Q[j * 4], Q[j * 4 + 1], Q[j * 4 + 2], Q[j * 4 + 3], I[o + 3], I[o + 4], I[o + 5], I[o + 6], q); const sc = S[j] * I[o + 7] * G, r = j * 12;
      for (let a = 0; a < 3; a++) { qr(q[0], q[1], q[2], q[3], a === 0 ? 1 : 0, a === 1 ? 1 : 0, a === 2 ? 1 : 0, e); D[r + a] = e[0] * sc; D[r + 4 + a] = e[1] * sc; D[r + 8 + a] = e[2] * sc; }
      D[r + 3] = t0 * G; D[r + 7] = t1 * G; D[r + 11] = t2 * G;
    }
    // feet that stand on the ground are laid flat so shoes and soles meet the floor
    for (const sd of ['l', 'r']) { const f = this.jIdx[sd + '_foot'], y = (T[f * 3 + 1] + dy - lift) / S[f]; if (Math.abs(y - 7.39) > 1.1) continue; const b = this.jIdx[sd + '_ball'], r0 = this.footR || (this.footR = {}); if (!r0[sd]) { const I = B.ibind, inv = j => { const o = j * 8, q0 = -I[o + 3], q1 = -I[o + 4], q2 = -I[o + 5], q3 = I[o + 6], k = 1 / I[o + 7], v0 = [0, 0, 0]; qr(q0, q1, q2, q3, -I[o] * k, -I[o + 1] * k, -I[o + 2] * k, v0); return v0; }; const a = inv(f), c = inv(b); r0[sd] = { a, yaw: Math.atan2(c[0] - a[0], c[2] - a[2]) }; }
      const { a, yaw } = r0[sd], an = Math.atan2(T[b * 3] - T[f * 3], T[b * 3 + 2] - T[f * 3 + 2]) - yaw, c = Math.cos(an), si = Math.sin(an), k = S[f] * G, tx = T[f * 3] * G, ty = 7.39 * k + lift * G, tz = T[f * 3 + 2] * G;
      for (const n of ['foot', 'talocrural', 'subtalar', 'transversetarsal', 'ball']) { const r = this.jIdx[`${sd}_${n}`] * 12; D[r] = c * k; D[r + 1] = 0; D[r + 2] = si * k; D[r + 4] = 0; D[r + 5] = k; D[r + 6] = 0; D[r + 8] = -si * k; D[r + 9] = 0; D[r + 10] = c * k; D[r + 3] = tx - (D[r] * a[0] + D[r + 2] * a[2]); D[r + 7] = ty - k * a[1]; D[r + 11] = tz - (D[r + 8] * a[0] + D[r + 10] * a[2]); } }
    this.boneTex.needsUpdate = true; const h = this.jIdx.c_head * 12; this.headM.set(D[h], D[h + 1], D[h + 2], D[h + 3], D[h + 4], D[h + 5], D[h + 6], D[h + 7], D[h + 8], D[h + 9], D[h + 10], D[h + 11], 0, 0, 0, 1);
    this.updateEyes();
  }
  joint(n, out = new THREE.Vector3()) { const j = this.jIdx[n]; const G = this.state.scale || 1; return out.set(this.jT[j * 3] * G, (this.jT[j * 3 + 1] + this.dy) * G, this.jT[j * 3 + 2] * G); }
  updateEyes() {
    const [yaw, pitch] = this.state.gaze, q = new THREE.Matrix4(), t = new THREE.Matrix4();
    this.eyes.forEach((e, i) => { const conv = (i === 0 ? -1 : 1) * (this.state.verge || .012), kappa = (i === 0 ? 1 : -1) * .035; e.R.makeRotationFromEuler(new THREE.Euler(-pitch, yaw + conv + kappa, 0, 'YXZ')); const k = e.rad / 1.248 * this.state.eyeR; q.makeScale(k, k, k); t.makeTranslation(e.pos.x, e.pos.y, e.pos.z); e.L = t.clone().multiply(e.R).multiply(q); e.M.copy(this.headM).multiply(e.L); });
  }
  update({ body = false, id = false, head = false, bones = false } = {}) {
    if (body) this.updateBody(); if (id) this.updateIdentity(); if (body || id || head) this.updateHead(); if (body || id || bones) this.updateBones();
  }
}

function eq(r, p, y, o) { const cy = Math.cos(y / 2), sy = Math.sin(y / 2), cp = Math.cos(p / 2), sp = Math.sin(p / 2), cr = Math.cos(r / 2), sr = Math.sin(r / 2); o[0] = sr * cp * cy - cr * sp * sy; o[1] = cr * sp * cy + sr * cp * sy; o[2] = cr * cp * sy - sr * sp * cy; o[3] = cr * cp * cy + sr * sp * sy; }
function qm(x1, y1, z1, w1, x2, y2, z2, w2, o) { o[0] = w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2; o[1] = w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2; o[2] = w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2; o[3] = w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2; }
function qr(x, y, z, w, a, b, c, o) { const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a); o[0] = a + w * tx + y * tz - z * ty; o[1] = b + w * ty + z * tx - x * tz; o[2] = c + w * tz + x * ty - y * tx; }

// Eyeball with a corneal dome. +z is the optical axis, 1.248 cm radius, limbus at 0.6 cm.
export const EYE = { R: 1.248, limbus: .545, corneaR: .745, irisZ: 1.085 };
function eyeGeometry() {
  const { R, limbus, corneaR } = EYE, zl = Math.sqrt(R * R - limbus * limbus), cz = zl - Math.sqrt(corneaR * corneaR - limbus * limbus), nr = 56, na = 64, P = [], I = [], F = [];
  for (let i = 0; i <= nr; i++) { const u = i / nr, th = u < .5 ? u * 2 * .62 : .62 + (u - .5) * 2 * (Math.PI * .72 - .62); for (let j = 0; j <= na; j++) { const a = j / na * Math.PI * 2, sx = Math.sin(th), z0 = Math.cos(th); // intersect the ray from the centre with sphere / cornea, soft max
      const rs = R, b = z0 * cz, d = b * b - cz * cz + corneaR * corneaR, rc = d > 0 ? b + Math.sqrt(d) : 0, k = .012, h = Math.max(0, k - Math.abs(rs - rc)) / k, r = Math.max(rs, rc) + h * h * k * .25; P.push(Math.cos(a) * sx * r, Math.sin(a) * sx * r, z0 * r); } }
  for (let i = 0; i < nr; i++) for (let j = 0; j < na; j++) { const a = i * (na + 1) + j, b = a + na + 1; I.push(a, b, b + 1, a, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); g.computeVertexNormals(); const N = g.attributes.normal; for (let j = 0; j <= na; j++) N.setXYZ(j, 0, 0, 1); for (let i = 1; i <= nr; i++) { const a = i * (na + 1), b = a + na, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z); N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l); }
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 400); return g;
}
