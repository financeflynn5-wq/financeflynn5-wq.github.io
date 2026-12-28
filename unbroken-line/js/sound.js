// A quiet score made on the spot: moving air or water, and a slow chord that
// climbs as the timeline does. Off until asked for.
export class Sound {
  constructor() {
    const A = this.a = new (window.AudioContext || window.webkitAudioContext)(), out = this.out = A.createGain(); out.gain.value = 0; const cmp = A.createDynamicsCompressor(); out.connect(cmp).connect(A.destination);
    const len = A.sampleRate * 4, buf = A.createBuffer(1, len, A.sampleRate), d = buf.getChannelData(0); let b = 0; for (let i = 0; i < len; i++) { b = 0.985 * b + 0.015 * (Math.random() * 2 - 1); d[i] = b * 9; } for (let i = 0; i < 8000; i++) d[i] = d[i] * i / 8000 + d[len - 8000 + i] * (1 - i / 8000);
    const n = A.createBufferSource(); n.buffer = buf; n.loop = true; n.loopEnd = (len - 8000) / A.sampleRate; this.lp = A.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 300; this.ng = A.createGain(); this.ng.gain.value = 0.16; n.connect(this.lp).connect(this.ng).connect(out); n.start();
    const wet = A.createDelay(1); wet.delayTime.value = 0.43; const fb = A.createGain(); fb.gain.value = 0.55; wet.connect(fb).connect(wet); const wg = A.createGain(); wg.gain.value = 0.5; wet.connect(wg).connect(out); this.pf = A.createBiquadFilter(); this.pf.type = 'lowpass'; this.pf.frequency.value = 500; this.pf.connect(out); this.pf.connect(wet);
    this.v = [0, 1, 2, 3].map(i => { const g = A.createGain(); g.gain.value = 0.05; g.connect(this.pf); return [-4, 5].map(c => { const o = A.createOscillator(); o.type = i ? 'triangle' : 'sine'; o.detune.value = c + i; o.connect(g); o.start(); return o; }); });
  }
  set(on) { if (on) this.a.resume(); this.out.gain.setTargetAtTime(on ? 0.8 : 0, this.a.currentTime, 0.6); }
  tick(t, uw) {
    const T = this.a.currentTime, C = [[0, 7, 12, 15], [-4, 3, 8, 15], [-7, 5, 12, 17], [-2, 5, 10, 17], [0, 7, 14, 19], [-5, 7, 11, 19]], c = C[Math.floor(this.a.currentTime / 11) % C.length], root = 65.4 * (t < 180 ? 1 : 0.89);
    this.v.forEach((o, i) => o.forEach(q => q.frequency.setTargetAtTime(root * Math.pow(2, c[i] / 12), T, 1.4))); this.lp.frequency.setTargetAtTime(uw > 0.5 ? 190 : 900, T, 0.5); this.ng.gain.setTargetAtTime(uw > 0.5 ? 0.3 : 0.09, T, 0.5); this.pf.frequency.setTargetAtTime(380 + 5 * Math.min(t, 180), T, 1);
  }
}
