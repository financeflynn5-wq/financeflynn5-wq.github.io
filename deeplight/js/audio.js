// Procedural sound: ambient ocean, generative score, engine and effects.
import { clamp, R, rr, pick } from './util.js';

let ctx = null, master, musicBus, sfxBus, verb, verbIn, engineG, engineO, engineF, ambG, ambF, ok = false;
let depth = 0, zone = 1, danger = 0, nextChord = 0, nextBell = 0, nextSong = 0, chordI = 0;
const lastPlay = {};
let muted = false;

function impulse(sec = 3.2) {
  const n = ctx.sampleRate * sec, b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (R() * 2 - 1) * Math.pow(1 - i / n, 2.6); }
  return b;
}
function noiseBuf(sec = 2, brown = false) {
  const n = ctx.sampleRate * sec, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) { const w = R() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
  return b;
}
let NB, BB;

export const Audio = {
  init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    NB = noiseBuf(2); BB = noiseBuf(4, true);
    master = ctx.createGain(); master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    verb = ctx.createConvolver(); verb.buffer = impulse();
    verbIn = ctx.createGain(); verbIn.gain.value = 0.55; verbIn.connect(verb).connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.5; musicBus.connect(master); musicBus.connect(verbIn);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
    const sfxVerb = ctx.createGain(); sfxVerb.gain.value = 0.25; sfxBus.connect(sfxVerb).connect(verbIn);
    // ambient water
    const amb = ctx.createBufferSource(); amb.buffer = BB; amb.loop = true;
    ambF = ctx.createBiquadFilter(); ambF.type = 'lowpass'; ambF.frequency.value = 500;
    ambG = ctx.createGain(); ambG.gain.value = 0.45;
    amb.connect(ambF).connect(ambG).connect(master); amb.start();
    // engine
    engineO = ctx.createOscillator(); engineO.type = 'sawtooth'; engineO.frequency.value = 42;
    const en = ctx.createBufferSource(); en.buffer = NB; en.loop = true;
    engineF = ctx.createBiquadFilter(); engineF.type = 'lowpass'; engineF.frequency.value = 220; engineF.Q.value = 2;
    engineG = ctx.createGain(); engineG.gain.value = 0;
    const eng2 = ctx.createGain(); eng2.gain.value = 0.18;
    engineO.connect(engineF); en.connect(eng2).connect(engineF);
    engineF.connect(engineG).connect(master);
    engineO.start(); en.start();
    ok = true;
  },
  get ready() { return ok; },
  toggleMute() { muted = !muted; if (master) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.1); return muted; },
  update(dt, d, throttle, speed, dang) {
    if (!ok) return;
    depth = d; zone = d < 90 ? 1 : d < 210 ? 2 : d < 360 ? 3 : 4; danger = dang;
    const t = ctx.currentTime;
    engineG.gain.setTargetAtTime(0.05 + throttle * 0.16, t, 0.15);
    engineO.frequency.setTargetAtTime(38 + speed * 2.2, t, 0.2);
    engineF.frequency.setTargetAtTime(160 + speed * 22, t, 0.2);
    ambF.frequency.setTargetAtTime(clamp(650 - d * 1.2, 140, 650), t, 1);
    if (t > nextChord) this.chord();
    if (t > nextBell) this.bell();
    if (zone >= 3 && t > nextSong) this.song();
  },
  chord() {
    const prog = [
      [[62, 69, 74, 76, 81], [58, 65, 70, 74, 77], [53, 60, 65, 69, 72], [60, 67, 72, 74, 79]],
      [[57, 64, 67, 71, 76], [53, 60, 64, 67, 72], [55, 62, 65, 69, 74], [52, 59, 64, 67, 71]],
      [[50, 57, 60, 65], [46, 53, 58, 62], [48, 55, 58, 63], [45, 52, 57, 60]],
      [[49, 56, 61, 64], [47, 54, 58, 61], [50, 55, 61, 66], [44, 51, 56, 63]],
    ][zone - 1];
    const notes = prog[chordI++ % prog.length];
    const dur = zone >= 3 ? 11 : 9;
    nextChord = ctx.currentTime + dur - 2;
    const cut = [1400, 900, 600, 520][zone - 1];
    notes.forEach((n, i) => {
      const f = 440 * Math.pow(2, (n - 69) / 12);
      for (const det of [-6, 7]) {
        const o = ctx.createOscillator(); o.type = zone === 4 ? 'triangle' : 'sawtooth'; o.frequency.value = f; o.detune.value = det;
        const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cut; fl.Q.value = 0.4;
        const g = ctx.createGain(); const t0 = ctx.currentTime;
        const peak = (i === 0 ? 0.05 : 0.03) * (zone === 4 ? 1.4 : 1);
        g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak, t0 + 3); g.gain.setValueAtTime(peak, t0 + dur - 3); g.gain.linearRampToValueAtTime(0, t0 + dur + 1);
        o.connect(fl).connect(g).connect(musicBus); o.start(t0); o.stop(t0 + dur + 1.2);
      }
    });
    if (zone >= 2) { // sub drone
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 440 * Math.pow(2, (notes[0] - 12 - 69) / 12);
      const g = ctx.createGain(), t0 = ctx.currentTime;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.09, t0 + 3); g.gain.linearRampToValueAtTime(0, t0 + dur + 1);
      o.connect(g).connect(musicBus); o.start(t0); o.stop(t0 + dur + 1.2);
    }
  },
  bell() {
    const scale = [[74, 76, 79, 81, 83, 86, 88], [69, 71, 72, 76, 79, 81], [62, 65, 69, 72, 74], [61, 62, 66, 68, 73]][zone - 1];
    nextBell = ctx.currentTime + [1.2, 2.2, 3.5, 4.5][zone - 1] * rr(0.6, 1.6);
    const n = pick(scale), f = 440 * Math.pow(2, (n - 69) / 12);
    const o = ctx.createOscillator(); o.type = zone >= 3 ? 'sine' : 'triangle'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2.76;
    const g = ctx.createGain(), g2 = ctx.createGain(), t0 = ctx.currentTime;
    const v = zone === 1 ? 0.06 : 0.05;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(v, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.5);
    g2.gain.setValueAtTime(0, t0); g2.gain.linearRampToValueAtTime(v * 0.3, t0 + 0.01); g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.2);
    o.connect(g).connect(musicBus); o2.connect(g2).connect(musicBus);
    o.start(t0); o2.start(t0); o.stop(t0 + 3.6); o2.stop(t0 + 1.3);
  },
  // whale-like glides from the deep: the "song"
  song(boost = 0) {
    nextSong = ctx.currentTime + (zone === 4 ? rr(5, 10) : rr(14, 26)) / (1 + boost);
    const t0 = ctx.currentTime, d = rr(2.5, 4.5);
    const f0 = rr(180, 320) * (zone === 4 ? 0.8 : 1);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f0 * rr(1.3, 1.9), t0 + d * 0.5); o.frequency.exponentialRampToValueAtTime(f0 * rr(0.6, 0.9), t0 + d);
    const vib = ctx.createOscillator(); vib.frequency.value = 5; const vg = ctx.createGain(); vg.gain.value = 6; vib.connect(vg).connect(o.frequency);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.06, t0 + d * 0.3); g.gain.linearRampToValueAtTime(0, t0 + d);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 600; bp.Q.value = 0.6;
    o.connect(bp).connect(g).connect(verbIn); g.connect(musicBus);
    o.start(t0); vib.start(t0); o.stop(t0 + d + 0.1); vib.stop(t0 + d + 0.1);
  },
  sfx(name, vol = 1) {
    if (!ok) return;
    const now = ctx.currentTime;
    if (lastPlay[name] && now - lastPlay[name] < 0.04) return;
    lastPlay[name] = now;
    const t0 = now;
    const out = ctx.createGain(); out.gain.value = vol; out.connect(sfxBus);
    const osc = (type, f, a, dcy, f2, dst = out) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t0);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dcy);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(a, t0 + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dcy);
      o.connect(g).connect(dst); o.start(t0); o.stop(t0 + dcy + 0.05);
    };
    const noise = (type, f, q, a, dcy, f2) => {
      const s = ctx.createBufferSource(); s.buffer = NB;
      const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t0); fl.Q.value = q;
      if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + dcy);
      const g = ctx.createGain(); g.gain.setValueAtTime(a, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dcy);
      s.connect(fl).connect(g).connect(out); s.start(t0, R()); s.stop(t0 + dcy + 0.05);
    };
    switch (name) {
      case 'missile': noise('bandpass', 900, 1.5, 0.5, 0.6, 2500); osc('sawtooth', 220, 0.08, 0.3, 80); break;
      case 'boom': noise('lowpass', 1200, 0.7, 0.9, 1.4, 60); osc('sine', 90, 0.6, 0.9, 28); break;
      case 'smallboom': noise('lowpass', 1800, 0.7, 0.4, 0.5, 200); osc('sine', 140, 0.25, 0.4, 50); break;
      case 'claw': osc('square', 160, 0.05, 0.12, 90); noise('highpass', 3000, 0.7, 0.15, 0.25, 6000); break;
      case 'harpoon': noise('bandpass', 1600, 2, 0.4, 0.35, 500); osc('triangle', 600, 0.08, 0.2, 180); break;
      case 'net': noise('bandpass', 700, 1, 0.5, 0.7, 2000); break;
      case 'grab': [1, 1.414, 2.1, 2.9].forEach((k) => osc('square', 520 * k, 0.03, 0.25)); osc('sine', 90, 0.2, 0.15); break;
      case 'clank': [1, 1.7, 2.3].forEach((k) => osc('square', 380 * k, 0.04, 0.18)); break;
      case 'collect': [0, 4, 7, 12].forEach((s, i) => setTimeout(() => this.tone(784 * Math.pow(2, s / 12), 0.06, 0.6), i * 70)); break;
      case 'newspecies': [0, 4, 7, 11, 14].forEach((s, i) => setTimeout(() => this.tone(659 * Math.pow(2, s / 12), 0.07, 1.2), i * 90)); break;
      case 'ping': osc('sine', 1400, 0.08, 1.6); osc('sine', 1400 * 1.5, 0.02, 0.8); break;
      case 'hurt': noise('lowpass', 600, 1, 0.8, 0.6, 80); osc('square', 70, 0.25, 0.35, 40); break;
      case 'alarm': osc('square', 880, 0.05, 0.18); setTimeout(() => this.tone(660, 0.05, 0.18, 'square'), 200); break;
      case 'creak': { const s = ctx.createBufferSource(); s.buffer = NB; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 18; f.frequency.setValueAtTime(rr(120, 220), t0); f.frequency.linearRampToValueAtTime(rr(60, 110), t0 + 1.4); const g = ctx.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.9, t0 + 0.3); g.gain.linearRampToValueAtTime(0, t0 + 1.5); s.connect(f).connect(g).connect(out); s.start(t0); s.stop(t0 + 1.6); break; }
      case 'hiss': noise('bandpass', 2600, 3, 0.35, 0.5, 900); osc('sawtooth', 300, 0.05, 0.4, 120); break;
      case 'dock': [0, 7, 12, 16].forEach((s, i) => setTimeout(() => this.tone(392 * Math.pow(2, s / 12), 0.06, 1.4, 'triangle'), i * 120)); break;
      case 'buy': [0, 5, 9, 12, 17].forEach((s, i) => setTimeout(() => this.tone(523 * Math.pow(2, s / 12), 0.06, 0.5, 'triangle'), i * 55)); break;
      case 'deny': osc('square', 180, 0.06, 0.25, 120); break;
      case 'shatter': [1, 1.33, 1.78, 2.4, 3.1].forEach((k) => osc('triangle', 900 * k, 0.05, 1.2)); noise('highpass', 4000, 0.7, 0.4, 0.8); break;
      case 'wisp': osc('sine', 1200, 0.05, 0.8, 300); break;
      case 'pulse': osc('sine', 60, 0.6, 1.2, 25); noise('lowpass', 400, 1, 0.5, 1.0, 60); break;
      case 'boost': noise('bandpass', 500, 1, 0.25, 0.5, 1500); break;
      case 'switch': osc('triangle', 900, 0.04, 0.08); break;
      case 'win': [0, 7, 12, 16, 19, 24].forEach((s, i) => setTimeout(() => this.tone(262 * Math.pow(2, s / 12), 0.08, 4, 'triangle'), i * 260)); break;
    }
  },
  tone(f, a, d, type = 'sine') {
    if (!ok) return;
    const t0 = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(a, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g).connect(sfxBus); o.start(t0); o.stop(t0 + d + 0.05);
  },
};
