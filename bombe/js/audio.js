// All sound is synthesised: motor hum, brush whirr at the true sensing rate, carry thump, relays, room.
export class Sound {
  constructor() { this.on = false; this.vol = .8; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = (this.ctx = new C());
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; this.master = c.createGain(); this.master.gain.value = this.vol; this.master.connect(comp); comp.connect(c.destination);
    const n = c.sampleRate * 2, b = (this.noise = c.createBuffer(1, n, c.sampleRate)), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * .9, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 4.2); }
    const rv = c.createConvolver(); rv.buffer = ir; const rg = c.createGain(); rg.gain.value = .22; rv.connect(rg); rg.connect(this.master); this.bus = c.createGain(); this.bus.connect(this.master); this.bus.connect(rv);
    this.mach = c.createGain(); this.mach.gain.value = 1; this.pan = c.createStereoPanner(); this.mach.connect(this.pan); this.pan.connect(this.bus);
    const loop = (f, q, type = 'bandpass') => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.mach); s.start(0, Math.random()); return { g, fl, s }; };
    const osc = (f, type, v) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; const g = c.createGain(); g.gain.value = v; o.connect(g); o.start(); return { o, g }; };
    this.hum = c.createGain(); this.hum.gain.value = 0; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.connect(this.hum); this.hum.connect(this.mach); this.o = [[16.3, 'sine', .5], [48.8, 'sawtooth', .22], [97.6, 'sawtooth', .13], [195, 'triangle', .06]].map(a => { const k = osc(...a); k.g.connect(lp); k.f = a[0]; return k; });
    this.gear = loop(1150, 1.3); this.brush = loop(3100, .9); this.rumble = loop(130, .8);
    this.am = c.createOscillator(); this.am.type = 'triangle'; this.am.frequency.value = 42.25; this.amg = c.createGain(); this.amg.gain.value = 0; this.am.connect(this.amg); this.amg.connect(this.brush.g.gain); this.am.start();
    const room = c.createBufferSource(); room.buffer = b; room.loop = true; const rl = c.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 210; const rgn = c.createGain(); rgn.gain.value = .010; room.connect(rl); rl.connect(rgn); rgn.connect(this.master); room.start();
    this.on = true;
  }
  set volume(v) { this.vol = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, .05); }
  burst(f, q, dur, vol, type = 'bandpass', when = 0, out) { if (!this.on) return; const c = this.ctx, t = c.currentTime + when, s = c.createBufferSource(); s.buffer = this.noise; const l = c.createBiquadFilter(); l.type = type; l.frequency.value = f; l.Q.value = q; const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(l); l.connect(g); g.connect(out || this.bus); s.start(t, Math.random() * 1.5, dur + .02); }
  thud(f, dur, vol, when = 0, out) { if (!this.on) return; const c = this.ctx, t = c.currentTime + when, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f * 1.7, t); o.frequency.exponentialRampToValueAtTime(f * .6, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g); g.connect(out || this.bus); o.start(t); o.stop(t + dur + .02); }
  carry(slow) { this.thud(slow ? 74 : 96, .09, slow ? .40 : .24, 0, this.mach); this.burst(1500, 1.2, .035, slow ? .34 : .22, 'bandpass', 0, this.mach); this.burst(700, 1, .05, .16, 'bandpass', .055, this.mach); if (slow) this.burst(2300, 2, .05, .22, 'bandpass', .09, this.mach); }
  relay(v = .05) { this.burst(3600 + Math.random() * 1400, 3, .014, v); }
  stopClunk() { this.thud(58, .22, .8, 0); this.burst(900, .8, .12, .5); for (let i = 0; i < 9; i++) this.burst(3200 + Math.random() * 1500, 3, .016, .13, 'bandpass', .05 + i * .013 + Math.random() * .01); this.burst(2100, 5, .30, .10, 'bandpass', .12); }
  toggle() { this.burst(2700, 2.2, .018, .35); this.thud(240, .03, .12); }
  rocker() { this.burst(1500, 1.5, .03, .5); this.thud(130, .07, .3); }
  drumOn() { this.thud(150, .07, .26); this.burst(1900, 1.4, .035, .26); this.burst(3400, 3, .02, .14, 'bandpass', .045); }
  tick() { this.burst(4200, 4, .010, .10); }
  plug() { this.burst(850, 1.1, .05, .32); this.thud(115, .06, .2); this.burst(2600, 2, .02, .12, 'bandpass', .03); }
  key() { this.burst(1700, 1.6, .025, .30); this.thud(190, .04, .16); this.burst(3100, 2, .02, .14, 'bandpass', .05); }
  print() { this.burst(1250, 1.1, .035, .40); this.thud(140, .05, .28); this.burst(4000, 2, .016, .14, 'bandpass', .02); }
  step() { this.burst(320, .9, .06, .10, 'lowpass'); this.thud(86, .05, .07); }
  paper() { this.burst(3800, .6, .16, .09, 'highpass'); }
  bell() { if (!this.on) return; const c = this.ctx, t = c.currentTime; for (const [f, v] of [[1870, .10], [2790, .05], [4120, .025]]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + 1.5); o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + 1.6); } }
  update({ motor, clutch, speed, sensing, near, pan }) {
    if (!this.on) return; const t = this.ctx.currentTime, k = .06, s = Math.min(2.2, .75 + .25 * Math.log2(1 + speed));
    this.mach.gain.setTargetAtTime(near, t, .08); this.pan.pan.setTargetAtTime(pan, t, .08);
    this.hum.gain.setTargetAtTime(motor * .30, t, k); this.o.forEach(o => o.o.frequency.setTargetAtTime(Math.max(4, o.f * motor), t, k));
    this.rumble.g.gain.setTargetAtTime(motor * .10 + clutch * .22, t, k); this.gear.g.gain.setTargetAtTime(clutch * .060 + motor * .008, t, k); this.gear.fl.frequency.setTargetAtTime(900 + 500 * s * clutch, t, k);
    const br = clutch * (sensing ? .085 : .030); this.brush.g.gain.setTargetAtTime(br, t, .012); this.amg.gain.setTargetAtTime(br * .8, t, .012); this.am.frequency.setTargetAtTime(Math.max(3, 42.25 * Math.min(speed, 5) * clutch), t, k); this.brush.fl.frequency.setTargetAtTime(2300 + 900 * s, t, k);
  }
}
