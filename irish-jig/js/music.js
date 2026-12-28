// The band: fiddle, whistle, pipes, guitar, bass and bodhran, all synthesised, playing four
// traditional jigs. The taps come from the dancer's own foot contacts, so they always match.
import { SECTIONS, DURATION, tOf } from './choreo.js';

// ABC-style notation, one string of 8 bars per part. Traditional tunes, public domain.
export const TUNES = {
  kesh: { sharps: 'f', parts: ['G3 GAB|A3 ABd|edd gdd|edB dBA|G3 GAB|A3 ABd|edd gdB|AGF G3', 'BAB dBd|ege dBG|BAB dBG|ABA AGA|BAB dBd|ege dBd|gfg aga|bgg g3'], ch: ['G G|D D|C G|C D|G G|D D|C G|D G', 'G G|C G|G G|D D|G G|C G|C D|G G'], drone: 43 },
  swallow: { sharps: 'fc', parts: ['GEE BEE|GEE BAG|FDD ADD|dcd AGF|GEE BEE|GEE B2c|dcB AGF|GEE E3', 'Bcd e2f|e2f edB|Bcd e2f|edB d3|Bcd e2f|e2f edB|dcB AGF|GEE E3'], ch: ['Em Em|Em Em|D D|D D|Em Em|Em G|D D|Em Em', 'Em Em|Em Em|Em Em|G D|Em Em|Em G|D D|Em Em'], drone: 40 },
  morrison: { sharps: 'fc', parts: ['E3 B3|EBE AFD|EDE B3|dcB AFD|E3 B3|EBE AFD|G3 FGA|dAG FED', 'Bee fee|aee fee|Bee fee|a2g fed|Bee fee|aee fee|gfe d2A|BAG FED'], ch: ['Em Em|Em D|Em Em|G D|Em Em|Em D|G D|G D', 'Em Em|Em Em|Em Em|D D|Em Em|Em Em|C D|G D'], drone: 40 },
  washer: { sharps: 'f', parts: ['BGG DGG|BGB dcB|cAA EAA|cAc edc|BGG DGG|BGB dcB|cBc Adc|BGG G3', 'gdg gdg|gdg bag|fdf fdf|fdf agf|egg dgg|cgg Bgg|cBc Adc|BGG G3'], ch: ['G G|G G|Am Am|D D|G G|G G|C D|G G', 'G G|G G|D D|D D|C G|C G|C D|G G'], drone: 43 },
};
TUNES.kesh2 = { ...TUNES.kesh, up: 2, drone: 45 };
const CH = { G: [43, 50, 55, 59, 62, 67], D: [38, 50, 57, 62, 66, 69], C: [36, 48, 55, 60, 64, 67], Em: [40, 47, 55, 59, 64, 67], Am: [45, 52, 57, 60, 64, 69] };
const SEMI = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
export function parse(part, sharps) {
  return part.split('|').map((bar) => { let at = 0; const out = []; for (const [, l, d] of bar.matchAll(/([A-Ga-g])(\d?)/g)) { const n = +d || 1, low = l.toLowerCase(); out.push([at, n, (l === low ? 72 : 60) + SEMI[low] + (sharps.includes(low) ? 1 : 0)]); at += n; } return out; });
}
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class Band {
  constructor(dance) {
    this.dance = dance; this.ev = []; this.rate = 1; this.vol = 1; this.compose();
  }
  add(t, v, a) { this.ev.push([t, v, a]); }
  compose() {
    const S = SECTIONS; let sec = 0;
    for (const s of S) {
      if (!s.tune) continue;
      const T = TUNES[s.tune], up = T.up || 0, n = sec++;
      const parts = T.parts.map((p) => parse(p, T.sharps)), ch = T.ch.map((c) => c.split('|').map((b) => b.split(' ')));
      [0, 0, 1, 1].forEach((p, q) => {
        const e0 = s.e0 + q * 48, full = n * 4 + q; // the band builds with every pass
        parts[p].forEach((bar, b) => {
          const eb = e0 + b * 6;
          for (const [at, len, m] of bar) {
            const beat = at === 0 || at === 3, acc = beat ? 1 : at === 2 || at === 5 ? 0.72 : 0.62, sw = at === 1 || at === 4 ? 0.06 : at === 2 || at === 5 ? 0.03 : 0;
            const t = tOf(eb + at + sw), d = len * s.beat;
            const grace = (beat && (len > 1 || (at + b + q) % 4 === 0)) ? 1 : 0;
            this.add(t, 'fiddle', { m: m + up, d, a: acc, grace, long: len >= 2 });
            if (full >= 2) this.add(t + 0.004, 'flute', { m: m + up + (full >= 12 && q % 2 ? 12 : 0), d, a: acc * (full >= 4 ? 1 : 0.7), grace: grace && b % 2 });
            if (full >= 8 && (q >= 2 || full >= 14)) this.add(t + 0.002, 'pipes', { m: m + up, d, a: acc });
            if (full >= 16) this.add(t - 0.006, 'fiddle', { m: m + up - 12, d, a: acc * 0.6, grace: 0 });
          }
          for (const h of [0, 1]) {
            const c = CH[ch[p][b][h]].map((x) => x + up), e = eb + h * 3;
            if (full >= 1) { this.add(tOf(e), 'strum', { c, a: h ? 0.8 : 1, dn: 1 }); this.add(tOf(e + 2.03), 'strum', { c: c.slice(2), a: 0.55, dn: 0 }); if (full >= 6) this.add(tOf(e + 1.05), 'strum', { c: c.slice(3), a: 0.32, dn: 0 }); }
            if (full >= 3) this.add(tOf(e), 'bass', { m: (c[0] > 41 ? c[0] - 12 : c[0]) + (h && ch[p][b][0] === ch[p][b][1] ? 7 : 0), d: s.beat * 2.4, a: h ? 0.8 : 1 });
          }
          // bodhran: DUM da-da DUM da-da with rolls at the turn of a phrase
          const roll = b === 3 || b === 7;
          [[0, 1, 0], [1, 0.35, 1], [2, 0.5, 1], [3, 0.85, 0], [4, 0.35, 1], [5, 0.6, 1]].forEach(([k, a, hi]) => { this.add(tOf(eb + k), 'drum', { a: a * (0.6 + Math.min(0.4, full * 0.03)), hi }); if (roll && k >= 3) this.add(tOf(eb + k + 0.5), 'drum', { a: a * 0.6, hi: 1 }); else if (full >= 8 && k % 3 === 2) this.add(tOf(eb + k + 0.5), 'drum', { a: 0.3, hi: 1 }); });
          if (full >= 16) for (const k of [0, 3]) this.add(tOf(eb + k), 'claps', { a: 0.5 });
        });
        this.add(tOf(e0), 'drone', { m: T.drone + (T.up || 0), d: tOf(e0 + 48) - tOf(e0), a: 0.5 + Math.min(0.5, full * 0.04) });
      });
    }
    // opening: drone, a heartbeat on the drum, one slow phrase of whistle
    const A = S[0]; this.add(0.3, 'drone', { m: 43, d: A.t1 - 0.3, a: 0.8 });
    for (let b = 2; b < 8; b++) { this.add(tOf(b * 6), 'drum', { a: 0.55 + b * 0.05, hi: 0 }); this.add(tOf(b * 6 + 2), 'drum', { a: 0.25 + b * 0.03, hi: 0 }); if (b > 4) for (const k of [3, 4, 5]) this.add(tOf(b * 6 + k), 'drum', { a: 0.2 + 0.06 * (b - 4) * (k - 2), hi: 1 }); }
    [[0, 4, 74], [4, 2, 71], [6, 5, 67], [11, 1, 69], [12, 3, 71], [15, 3, 74], [18, 5, 76], [23, 1, 74], [24, 4, 71], [28, 2, 69], [30, 6, 67]].forEach(([e, d, m]) => this.add(tOf(e + 1), 'flute', { m, d: d * A.beat * 1.02, a: 0.75, grace: d > 3, slow: 1 }));
    [[42, 62], [43, 64], [44, 66]].forEach(([e, m], i) => this.add(tOf(e + 3), 'fiddle', { m, d: A.beat, a: 0.6 + i * 0.15, grace: 0 }));
    // final chord, then the crowd
    const F = S.at(-1), t = tOf(F.e0), c = CH.G.map((x) => x + 2);
    for (const [k, m] of [[0, 81], [1, 83], [2, 85], [3, 88], [4, 85], [5, 83]]) { this.add(tOf(F.e0 + k), 'fiddle', { m: m - (k > 3 ? 0 : 0), d: F.beat, a: 0.9, grace: 0 }); this.add(tOf(F.e0 + k), 'flute', { m, d: F.beat, a: 0.9 }); }
    const te = tOf(F.e0 + 6.5); for (const m of [57, 69, 76, 81]) this.add(te, 'fiddle', { m, d: 1.5, a: 0.95, grace: 0, long: 1 }); this.add(te, 'flute', { m: 81, d: 1.5, a: 1 }); this.add(te, 'strum', { c, a: 1.2, dn: 1 }); this.add(te, 'bass', { m: 33, d: 1.6, a: 1.1 }); this.add(te, 'drum', { a: 1.2, hi: 0 }); this.add(t, 'drum', { a: 1.1, hi: 0 }); this.add(t, 'strum', { c, a: 1.1, dn: 1 }); this.add(te, 'drone', { m: 45, d: 1.7, a: 1 });
    this.add(tOf(F.e0 + 9), 'crowd', { d: DURATION - tOf(F.e0 + 9) + 1.5 });
    for (const k of this.dance.taps) this.add(k.t, 'tap', k);
    this.ev.sort((a, b) => a[0] - b[0]);
  }

  // ---------- sound ----------
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = (this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' })), sr = C.sampleRate;
    this.master = C.createGain(); const lim = C.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 6; lim.attack.value = 0.004; lim.release.value = 0.16; this.master.connect(lim); lim.connect(C.destination); this.master.gain.value = this.vol * 0.8;
    // hall reverb from shaped noise
    const ir = C.createBuffer(2, sr * 2.3, sr); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let l = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, k = Math.exp(-t * 3.0) * (t < 0.018 ? t / 0.018 : 1); l += (Math.random() * 2 - 1 - l) * (0.75 * Math.exp(-t * 1.5) + 0.08); d[i] = l * k; } }
    this.rev = C.createConvolver(); this.rev.buffer = ir; const rg = C.createGain(); rg.gain.value = 0.9; this.rev.connect(rg); rg.connect(this.master);
    const nz = (this.noise = C.createBuffer(1, sr * 2, sr)).getChannelData(0); for (let i = 0; i < nz.length; i++) nz[i] = Math.random() * 2 - 1;
    this.ks = new Map(); this.taps = this.makeTaps(); this.clap = this.makeClap();
    const h = (a) => C.createPeriodicWave(new Float32Array(a.length + 1), new Float32Array([0, ...a]));
    this.wF = h([1, 0.62, 0.55, 0.38, 0.42, 0.26, 0.20, 0.22, 0.13, 0.10, 0.09, 0.06, 0.06, 0.04, 0.03, 0.03]);
    this.wW = h([1, 0.32, 0.10, 0.045, 0.02, 0.01]);
    this.wP = h([0.55, 0.75, 1, 0.8, 0.62, 0.5, 0.42, 0.3, 0.26, 0.2, 0.16, 0.12, 0.1, 0.07, 0.05]);
    this.session();
  }
  session() { // a fresh set of buses, so a seek or pause can drop everything already queued
    const C = this.ctx; if (this.bus) { const o = this.bus; o.out.gain.setTargetAtTime(0, C.currentTime, 0.015); o.rv.gain.setTargetAtTime(0, C.currentTime, 0.015); setTimeout(() => { o.out.disconnect(); o.rv.disconnect(); }, 200); }
    const b = (this.bus = { out: C.createGain() }); b.out.connect(this.master); b.rv = C.createGain(); b.rv.connect(this.rev);
    const mk = (g, pan, send, chain = []) => { const i = C.createGain(); let n = i; for (const [type, f, q, gain] of chain) { const x = C.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; x.gain.value = gain || 0; n.connect(x); n = x; } const v = C.createGain(); v.gain.value = g; n.connect(v); const p = C.createStereoPanner(); p.pan.value = pan; v.connect(p); p.connect(b.out); const s = C.createGain(); s.gain.value = send; p.connect(s); s.connect(b.rv); return i; };
    b.fiddle = mk(0.17, -0.22, 0.32, [['peaking', 290, 2.2, 6], ['peaking', 480, 2.5, 4], ['peaking', 1150, 1.5, -3], ['peaking', 2700, 1.4, 6], ['highshelf', 5200, 0.7, -9]]);
    b.flute = mk(0.15, 0.24, 0.42, [['highshelf', 5000, 0.7, -5]]);
    b.pipes = mk(0.11, 0.42, 0.3, [['peaking', 1100, 1.2, 6], ['highshelf', 4200, 0.7, -8]]);
    b.drone = mk(0.05, 0.1, 0.35, [['lowpass', 900, 0.6]]);
    b.strum = mk(0.20, -0.42, 0.16, [['highpass', 110, 0.6], ['peaking', 2600, 1, 3]]);
    b.bass = mk(0.62, 0, 0.05, [['lowpass', 700, 0.6]]);
    b.drum = mk(0.44, 0.12, 0.2);
    b.tap = mk(1.25, 0, 0.13);
    b.crowd = mk(0.5, 0, 0.35);
    this.ptr = null;
  }
  makeTaps() { // fibreglass tips on a sprung wooden floor
    const C = this.ctx, sr = C.sampleRate, out = {}, spec = { toe: [0.10, [[1850, 70, .7], [2650, 95, .5], [880, 48, .55], [410, 34, .5]], .9, 0], tip: [0.07, [[2500, 110, .8], [3600, 140, .5], [1250, 80, .4]], .7, 0], heel: [0.12, [[1150, 60, .8], [620, 40, .8], [2100, 90, .4], [240, 28, .5]], .8, .3], stamp: [0.22, [[960, 46, .7], [430, 26, .9], [1900, 80, .5], [205, 18, .9]], 1, 1], brush: [0.09, [[2300, 90, .28], [1400, 70, .22]], .9, 0], click: [0.09, [[2900, 75, .9], [4300, 110, .5], [1700, 90, .4]], .6, 0] };
    for (const k in spec) { const [len, modes, nz, low] = spec[k]; out[k] = []; for (let v = 0; v < 5; v++) { const b = C.createBuffer(1, sr * len, sr), d = b.getChannelData(0), dt = 0.96 + Math.random() * 0.08; let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; let y = 0; for (const [f, dc, a] of modes) y += Math.sin(6.2832 * f * dt * t) * Math.exp(-t * dc) * a; const n = Math.random() * 2 - 1; lp += (n - lp) * 0.55; y += (n - lp * 0.6) * nz * Math.exp(-t * (k === 'brush' ? 60 : 240)) * (k === 'brush' ? Math.min(1, t / 0.008) : 1); if (low) y += Math.sin(6.2832 * (82 * t + 1.6 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 20) * 1.3 * low; d[i] = y * 0.42 * Math.min(1, t / 0.0004) * Math.min(1, (len - t) / 0.01); } out[k].push(b); } }
    return out;
  }
  makeClap() { const C = this.ctx, sr = C.sampleRate, o = []; for (let v = 0; v < 8; v++) { const b = C.createBuffer(1, sr * 0.09, sr), d = b.getChannelData(0), f = 900 + Math.random() * 900; let a = 0, q = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, n = Math.random() * 2 - 1; const w = 6.2832 * f / sr; a += w * (n - q - a * 0.7); q += w * a; d[i] = a * Math.exp(-t * 70) * 0.5; } o.push(b); } return o; }
  pluck(m, bright) { // Karplus-Strong string, cached per pitch
    const key = m + (bright ? 0 : 1000); if (this.ks.has(key)) return this.ks.get(key);
    const C = this.ctx, sr = C.sampleRate, f = hz(m), n = Math.floor(sr / f - 0.5), len = Math.floor(sr * (bright ? 1.1 : 1.5)), b = C.createBuffer(1, len, sr), d = b.getChannelData(0), z = new Float32Array(n); let l = 0;
    for (let i = 0; i < n; i++) { const r = Math.random() * 2 - 1; l += (r - l) * (bright ? 0.62 : 0.22); z[i] = l; } const pick = Math.floor(n * 0.18), w = z.slice(); for (let i = 0; i < n; i++) z[i] = w[i] - 0.8 * w[(i + pick) % n];
    let p = 0; const dec = bright ? 0.9945 : 0.997; for (let i = 0; i < len; i++) { const q = (p + 1) % n; d[i] = z[p]; z[p] = (z[p] * 0.5 + z[q] * 0.5) * dec; p = q; } for (let i = 0; i < 400; i++) d[len - 1 - i] *= i / 400;
    this.ks.set(key, b); return b;
  }
  buf(b, t, dest, g, rate = 1) { const s = this.ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; const v = this.ctx.createGain(); v.gain.value = g; s.connect(v); v.connect(dest); s.start(t); return v; }

  play(kind, a, t) {
    const C = this.ctx, B = this.bus, k = 1 / this.rate, now = C.currentTime; t = Math.max(t, now + 0.002);
    if (kind === 'fiddle' || kind === 'flute' || kind === 'pipes') {
      const d = a.d * k, f = hz(a.m + (kind === 'flute' && !a.slow ? 12 : 0)), g = C.createGain(), o = C.createOscillator(), end = t + d;
      o.setPeriodicWave(kind === 'fiddle' ? this.wF : kind === 'flute' ? this.wW : this.wP); o.frequency.setValueAtTime(f, t);
      if (a.grace) { o.frequency.setValueAtTime(f * (kind === 'fiddle' ? 1.1892 : 1.1225), t); o.frequency.setValueAtTime(f, t + 0.034); }
      const at = kind === 'fiddle' ? 0.016 : kind === 'flute' ? 0.022 : 0.006, pk = a.a;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(pk, t + at); g.gain.linearRampToValueAtTime(pk * 0.72, t + Math.min(d * 0.5, 0.12)); if (a.long && kind === 'fiddle') g.gain.linearRampToValueAtTime(pk * 0.9, end - 0.05); g.gain.setTargetAtTime(0.0001, end - 0.012, kind === 'pipes' ? 0.006 : 0.016);
      o.connect(g); g.connect(B[kind]); o.start(t); o.stop(end + 0.12);
      if (kind === 'fiddle') { const o2 = C.createOscillator(); o2.setPeriodicWave(this.wF); o2.frequency.setValueAtTime(f, t); if (a.grace) { o2.frequency.setValueAtTime(f * 1.1892, t); o2.frequency.setValueAtTime(f, t + 0.034); } o2.detune.value = 6; o2.connect(g); o2.start(t); o2.stop(end + 0.12); const n = C.createBufferSource(); n.buffer = this.noise; const q = C.createBiquadFilter(); q.type = 'bandpass'; q.frequency.value = 3200; q.Q.value = 0.7; const ng = C.createGain(); ng.gain.setValueAtTime(0.16 * pk, t); ng.gain.setTargetAtTime(0.018, t + 0.006, 0.018); ng.gain.setTargetAtTime(0, end - 0.02, 0.01); n.connect(q); q.connect(ng); ng.connect(B.fiddle); n.start(t, Math.random()); n.stop(end + 0.05); }
      if (d > 0.3) { const v = C.createOscillator(), vg = C.createGain(); v.frequency.value = 5.4; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * (kind === 'flute' ? 0.004 : 0.007), t + Math.min(0.4, d * 0.6)); v.connect(vg); vg.connect(o.frequency); v.start(t); v.stop(end + 0.1); }
      if (kind === 'flute') { const n = C.createBufferSource(); n.buffer = this.noise; n.loop = true; const q = C.createBiquadFilter(); q.type = 'bandpass'; q.frequency.value = f * 2; q.Q.value = 3; const ng = C.createGain(); ng.gain.setValueAtTime(0.22 * pk, t); ng.gain.setTargetAtTime(0.05 * pk, t + 0.01, 0.03); ng.gain.setTargetAtTime(0, end - 0.01, 0.02); n.connect(q); q.connect(ng); ng.connect(B.flute); n.start(t, Math.random()); n.stop(end + 0.1); }
    } else if (kind === 'drone') {
      const d = a.d * k, g = C.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(a.a, t + Math.min(1, d * 0.2)); g.gain.setTargetAtTime(0.0001, t + d - 0.08, 0.10); g.connect(B.drone);
      for (const [m, w, dt] of [[a.m, 1, -3], [a.m + 7, 0.55, 2], [a.m + 12, 0.8, 4], [a.m + 12, 0.6, -5]]) { const o = C.createOscillator(), v = C.createGain(); o.setPeriodicWave(this.wP); o.frequency.value = hz(m); o.detune.value = dt; v.gain.value = w; o.connect(v); v.connect(g); o.start(t); o.stop(t + d + 0.6); }
    } else if (kind === 'strum') { const n = a.dn ? a.c : [...a.c].reverse(); n.forEach((m, i) => this.buf(this.pluck(m, 1), t + i * 0.0075, B.strum, a.a * (0.9 - i * 0.06))); }
    else if (kind === 'bass') { const g = this.buf(this.pluck(a.m, 0), t, B.bass, a.a); g.gain.setTargetAtTime(0, t + a.d * k, 0.05); }
    else if (kind === 'drum') {
      const o = C.createOscillator(), g = C.createGain(), f = a.hi ? 128 : 84; o.frequency.setValueAtTime(f * 1.75, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.045); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a.a, t + 0.003); g.gain.setTargetAtTime(0, t + 0.012, a.hi ? 0.045 : 0.085); o.connect(g); g.connect(B.drum); o.start(t); o.stop(t + 0.6);
      const n = C.createBufferSource(); n.buffer = this.noise; const q = C.createBiquadFilter(); q.type = 'bandpass'; q.frequency.value = a.hi ? 1500 : 700; q.Q.value = 0.8; const ng = C.createGain(); ng.gain.setValueAtTime(a.a * (a.hi ? 0.32 : 0.22), t); ng.gain.setTargetAtTime(0, t + 0.002, a.hi ? 0.012 : 0.02); n.connect(q); q.connect(ng); ng.connect(B.drum); n.start(t, Math.random()); n.stop(t + 0.15);
    } else if (kind === 'claps') { for (let i = 0; i < 6; i++) this.buf(this.clap[(Math.random() * 8) | 0], t + Math.random() * 0.026, B.crowd, a.a * (0.25 + Math.random() * 0.3), 0.9 + Math.random() * 0.3); }
    else if (kind === 'crowd') { const d = Math.min(a.d * k, 14); for (let i = 0; i < d * 75; i++) { const u = Math.random() * d, e = Math.min(1, u / 0.5) * Math.min(1, (d - u) / 2.5); this.buf(this.clap[(Math.random() * 8) | 0], t + u, B.crowd, e * (0.10 + Math.random() * 0.30), 0.8 + Math.random() * 0.5); } }
    else if (kind === 'tap') { const b = this.taps[a.kind], v = b[(Math.random() * 5) | 0]; this.buf(v, t, B.tap, a.v * (a.kind === 'stamp' ? 1.15 : 0.95), 0.97 + Math.random() * 0.06); }
  }
  // called often; queues whatever falls in the next few hundred milliseconds
  pump(song, playing, when) {
    if (!this.ctx || !playing) return; const C = this.ctx, ahead = 0.3 * this.rate;
    if (this.ptr === null) { let i = 0; while (i < this.ev.length && this.ev[i][0] < song - 0.01) i++; this.ptr = i; for (let j = 0; j < i; j++) { const [t, v, a] = this.ev[j]; if (v === 'drone' && t + a.d > song + 0.5) this.play('drone', { ...a, d: t + a.d - song }, C.currentTime); } }
    while (this.ptr < this.ev.length && this.ev[this.ptr][0] < song + ahead) { const [t, v, a] = this.ev[this.ptr++]; this.play(v, a, when(t)); }
  }
  setVolume(v) { this.vol = v; if (this.ctx) this.master.gain.setTargetAtTime(v * 0.8, this.ctx.currentTime, 0.03); }
}
