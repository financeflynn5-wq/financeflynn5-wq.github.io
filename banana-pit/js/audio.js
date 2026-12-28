// All sound is synthesised: thuds, squelches, peel tears, and the roar of falling fruit.
export class Sound {
  constructor() { this.on = true; }
  start() { if (this.c) { this.c.resume(); return; } let c; try { c = new AudioContext(); } catch { return; } this.c = c; this.out = c.createGain(); this.out.gain.value = .8; const cp = c.createDynamicsCompressor(); this.out.connect(cp).connect(c.destination);
    const n = c.sampleRate * 2, b = this.noise = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    // rumble bed for bananas landing in bulk: a cloud of tiny thuds
    const m = c.sampleRate * 3, r = c.createBuffer(2, m, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const x = r.getChannelData(ch); for (let k = 0; k < 420; k++) { const s = Math.random() * m | 0, f = 90 + Math.random() * 190, a = .25 + Math.random() * .75, L = c.sampleRate * .07; for (let i = 0; i < L; i++) { const e = Math.exp(-i / (c.sampleRate * .014)); x[(s + i) % m] += a * e * (Math.sin(2 * Math.PI * f * i / c.sampleRate * (1 - i / L * .35)) * .7 + (Math.random() * 2 - 1) * .22 * Math.exp(-i / 260)); } } let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v)); for (let i = 0; i < m; i++) x[i] /= pk; }
    const src = c.createBufferSource(); src.buffer = r; src.loop = true; this.rain = c.createGain(); this.rain.gain.value = 0; this.rainF = c.createBiquadFilter(); this.rainF.type = 'lowpass'; this.rainF.frequency.value = 2400; src.connect(this.rainF).connect(this.rain).connect(this.out); src.start();
    const w = c.createBufferSource(); w.buffer = b; w.loop = true; const wf = c.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 320; this.wind = c.createGain(); this.wind.gain.value = .012; w.connect(wf).connect(this.wind).connect(this.out); w.start();
    const q = c.createBufferSource(); q.buffer = r; q.loop = true; q.playbackRate.value = 1.35; const qf = c.createBiquadFilter(); qf.type = 'lowpass'; qf.frequency.value = 1100; this.wade = c.createGain(); this.wade.gain.value = 0; q.connect(qf).connect(this.wade).connect(this.out); q.start(); }
  mute(v) { this.on = !v; if (this.c) this.out.gain.setTargetAtTime(v ? 0 : .8, this.c.currentTime, .03); }
  bed(rain, wade, under) { if (!this.c) return; const t = this.c.currentTime; this.rain.gain.setTargetAtTime(Math.min(.55, rain), t, .12); this.wade.gain.setTargetAtTime(Math.min(.35, wade), t, .08); this.rainF.frequency.setTargetAtTime(under ? 420 : 2600, t, .1); }
  n(dur, type, f0, f1, q, g, at = 0, atk = .004) { const c = this.c, t = c.currentTime + at, s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); const a = c.createGain(); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + atk); a.gain.exponentialRampToValueAtTime(.0006, t + dur); s.connect(f).connect(a).connect(this.out); s.start(t, Math.random() * 1.5, dur + .05); }
  o(dur, f0, f1, g, type = 'sine', at = 0) { const c = this.c, t = c.currentTime + at, s = c.createOscillator(); s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(f1, t + dur); const a = c.createGain(); a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(.0006, t + dur); s.connect(a).connect(this.out); s.start(t); s.stop(t + dur + .02); }
  play(n, v = 1) { if (!this.c || !this.on) return; const r = .88 + Math.random() * .24;
    if (n === 'step') { this.n(.09, 'lowpass', 900 * r, 180, .7, .20 * v); this.o(.08, 95 * r, 55, .22 * v); }
    else if (n === 'squish') { this.n(.20, 'bandpass', 520 * r, 1500 * r, 2.6, .30 * v, 0, .02); this.n(.26, 'bandpass', 1700 * r, 420, 5, .16 * v, .03, .03); this.o(.12, 150 * r, 62, .22 * v); for (let i = 0; i < 3; i++) this.o(.035, 420 + Math.random() * 700, 190, .05 * v, 'sine', .04 + Math.random() * .16); }
    else if (n === 'splash') { this.n(.5, 'lowpass', 1400, 160, .6, .55 * v, 0, .01); for (let i = 0; i < 16; i++) this.o(.07, 90 + Math.random() * 170, 60, .13 * v, 'sine', Math.random() * .5); }
    else if (n === 'jump') this.n(.12, 'lowpass', 700, 200, .7, .14 * v);
    else if (n === 'snap') { this.n(.05, 'highpass', 1400, 3200, .8, .5 * v, 0, .001); this.o(.05, 620, 190, .3 * v, 'triangle'); this.n(.18, 'bandpass', 900, 2200, 1.4, .18 * v, .03); }
    else if (n === 'tear') this.n(.12, 'bandpass', 2400, 900, 1.6, .22 * v);
    else if (n === 'rip') this.n(.07, 'bandpass', (1100 + Math.random() * 1500), 1500, 2.4, .12 * v, 0, .01);
    else if (n === 'bite') { this.n(.14, 'lowpass', 1500, 300, 1, .35 * v); for (let i = 0; i < 4; i++) this.n(.10, 'bandpass', 700 * r, 340, 3, .13 * v, .25 + i * .21, .03); }
    else if (n === 'throw') this.n(.22, 'bandpass', 420, 1300, 1, .18 * v, 0, .06);
    else if (n === 'grab') this.n(.07, 'lowpass', 1100, 300, .8, .16 * v);
    else if (n === 'button') { this.o(.09, 210, 70, .5, 'triangle'); this.n(.04, 'highpass', 2000, 3000, .7, .3, 0, .001); this.n(.03, 'highpass', 2600, 3000, .7, .12, .1, .001); }
    else if (n === 'chalk') this.n(.05, 'bandpass', 2600 * r, 3800, 3, .07); }
}
