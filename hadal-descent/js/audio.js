// Procedural sound: ambient ocean, adaptive score, engine, effects
export class Audio {
  constructor() { this.ctx = null; this.on = false; this.listener = null; this.zone = 0; this.musicVol = 0.8; this.sfxVol = 1; this.mode = 'explore'; }
  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(ctx.destination);
    // reverb
    this.verb = ctx.createConvolver(); this.verb.buffer = this.impulse(4.5, 2.6);
    this.verbIn = ctx.createGain(); this.verbIn.gain.value = 1; this.verbIn.connect(this.verb); const vg = ctx.createGain(); vg.gain.value = 0.55; this.verb.connect(vg); vg.connect(this.master);
    this.sfx = ctx.createGain(); this.sfx.gain.value = 1; this.sfx.connect(this.master);
    this.mus = ctx.createGain(); this.mus.gain.value = 0.32; this.mus.connect(this.master); this.musVerb = ctx.createGain(); this.musVerb.gain.value = 0.9; this.mus.connect(this.verbIn);
    // noise buffers
    this.noise = this.noiseBuf(2, 'white'); this.brown = this.noiseBuf(4, 'brown');
    // ambience
    const amb = ctx.createBufferSource(); amb.buffer = this.brown; amb.loop = true;
    this.ambF = ctx.createBiquadFilter(); this.ambF.type = 'lowpass'; this.ambF.frequency.value = 380;
    this.ambG = ctx.createGain(); this.ambG.gain.value = 0.32;
    amb.connect(this.ambF); this.ambF.connect(this.ambG); this.ambG.connect(this.master); amb.start();
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 140; lfo.connect(lg); lg.connect(this.ambF.frequency); lfo.start();
    // engine
    this.eng = ctx.createOscillator(); this.eng.type = 'sawtooth'; this.eng.frequency.value = 48;
    this.engF = ctx.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 180;
    this.engG = ctx.createGain(); this.engG.gain.value = 0;
    this.eng.connect(this.engF); this.engF.connect(this.engG); this.engG.connect(this.sfx); this.eng.start();
    const rush = ctx.createBufferSource(); rush.buffer = this.noise; rush.loop = true;
    this.rushF = ctx.createBiquadFilter(); this.rushF.type = 'bandpass'; this.rushF.frequency.value = 700; this.rushF.Q.value = 0.7;
    this.rushG = ctx.createGain(); this.rushG.gain.value = 0;
    rush.connect(this.rushF); this.rushF.connect(this.rushG); this.rushG.connect(this.sfx); rush.start();
    this.on = true;
    this.nextChord = ctx.currentTime + 0.5; this.chordI = 0; this.nextBell = ctx.currentTime + 3; this.nextPing = ctx.currentTime + 6; this.nextPulse = 0;
  }
  impulse(sec, decay) {
    const ctx = this.ctx, len = ctx.sampleRate * sec, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
    return b;
  }
  noiseBuf(sec, kind) {
    const ctx = this.ctx, len = ctx.sampleRate * sec, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
    return b;
  }
  vol(p) { if (!p || !this.listener) return 1; const d = p.distanceTo(this.listener); return 1 / (1 + d / 18); }
  // ---- per-frame
  update(dt, s) {
    if (!this.on) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this.listener = s.pos;
    const sp = s.speed;
    this.engG.gain.setTargetAtTime(0.03 + s.thrust * 0.07 + (s.boost ? 0.04 : 0), t, 0.1);
    this.eng.frequency.setTargetAtTime(42 + sp * 2.2 + (s.boost ? 18 : 0), t, 0.15);
    this.engF.frequency.setTargetAtTime(150 + sp * 18, t, 0.15);
    this.rushG.gain.setTargetAtTime(Math.min(0.12, sp * 0.006), t, 0.2);
    this.rushF.frequency.setTargetAtTime(400 + sp * 40, t, 0.2);
    const deep = Math.min(1, -s.depth / 420);
    this.ambF.frequency.setTargetAtTime(420 - deep * 260, t, 1);
    this.zone = s.zone;
    // music
    if (t > this.nextChord) this.playChord(t);
    if (t > this.nextBell) { this.bell(t); this.nextBell = t + 2.5 + Math.random() * 4 + (this.mode === 'boss' ? 99 : 0); }
    if (t > this.nextPing && this.mode !== 'boss') { this.ping(); this.nextPing = t + 9 + Math.random() * 8; }
    if (this.mode === 'boss' && t > this.nextPulse) { this.drum(t); this.nextPulse = t + 0.48; }
  }
  setMode(m) { this.mode = m; if (this.ctx) this.nextChord = this.ctx.currentTime + 0.1; }
  playChord(t) {
    const Z = this.mode === 'boss'
      ? [[33, 36, 40, 45], [31, 34, 38, 43], [29, 33, 36, 41], [32, 35, 39, 44]]
      : [
        [[50, 57, 62, 66, 69], [47, 54, 59, 62, 66], [43, 50, 55, 59, 62], [45, 52, 57, 61, 64]],
        [[40, 47, 52, 55, 59], [36, 43, 48, 52, 55], [45, 52, 55, 60, 64], [43, 47, 54, 59, 62]],
        [[38, 45, 50, 53, 56], [36, 43, 48, 51, 55], [34, 41, 46, 50, 53], [37, 44, 49, 52, 56]],
        [[36, 42, 48, 52, 58], [38, 44, 50, 54, 60], [35, 41, 47, 51, 57], [37, 43, 49, 53, 59]],
      ][this.zone];
    const chord = Z[this.chordI++ % Z.length];
    const dur = this.mode === 'boss' ? 3.8 : 9;
    const cut = this.mode === 'boss' ? 900 : [1400, 900, 600, 750][this.zone];
    for (const n of chord) this.padNote(n, t, dur, cut);
    this.nextChord = t + dur - 1.5;
  }
  padNote(m, t, dur, cut) {
    const ctx = this.ctx; const f = 440 * Math.pow(2, (m - 69) / 12);
    const g = ctx.createGain(); g.gain.value = 0;
    const flt = ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = cut; flt.Q.value = 0.4;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = f; o1.detune.value = -7;
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f; o2.detune.value = 6;
    o1.connect(flt); o2.connect(flt); flt.connect(g); g.connect(this.mus);
    const a = this.mode === 'boss' ? 0.3 : 2.5, peak = this.mode === 'boss' ? 0.05 : 0.035;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + dur - 2); g.gain.linearRampToValueAtTime(0, t + dur + 1.5);
    o1.start(t); o2.start(t); o1.stop(t + dur + 2); o2.stop(t + dur + 2);
  }
  bell(t) {
    const ctx = this.ctx;
    const scales = [[74, 76, 78, 81, 83, 86], [71, 74, 76, 79, 83], [62, 65, 67, 70, 74], [72, 74, 78, 80, 84, 86]];
    const sc = scales[this.zone]; const m = sc[Math.floor(Math.random() * sc.length)];
    const f = 440 * Math.pow(2, (m - 69) / 12);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 4);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * (this.zone === 3 ? 2.76 : 2.0); const g2 = ctx.createGain(); g2.gain.value = 0.3;
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(this.mus);
    o.start(t); o2.start(t); o.stop(t + 4.2); o2.stop(t + 4.2);
  }
  drum(t) {
    const ctx = this.ctx; const o = ctx.createOscillator(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.25);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    o.connect(g); g.connect(this.mus); o.start(t); o.stop(t + 0.45);
  }
  // ---- generic voices
  tone(f0, f1, dur, type = 'sine', vol = 0.2, verb = 0.3, dest) {
    if (!this.on) return; const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol * this.sfxVol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.sfx); if (verb) { const s = ctx.createGain(); s.gain.value = verb; g.connect(s); s.connect(this.verbIn); }
    o.start(t); o.stop(t + dur + 0.05);
  }
  burstN(dur, freq, q, vol, type = 'lowpass', sweep, verb = 0.3) {
    if (!this.on) return; const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur); f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol * this.sfxVol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfx); if (verb) { const v = ctx.createGain(); v.gain.value = verb; g.connect(v); v.connect(this.verbIn); }
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  ping() { this.tone(1250, 1180, 1.6, 'sine', 0.04, 1.2); }
  torpedo() { this.burstN(0.5, 1800, 0.8, 0.35, 'bandpass', 300); this.tone(320, 90, 0.4, 'sine', 0.25, 0.2); }
  explode(p) { const v = this.vol(p); this.burstN(1.8, 900, 0.5, 0.9 * v, 'lowpass', 60, 0.6); this.tone(70, 28, 1.2, 'sine', 0.6 * v, 0.3); }
  hiss(p, k = 0.5) { const v = this.vol(p) * k; this.burstN(0.6, 3500, 2, 0.25 * v, 'bandpass', 1800, 0.2); }
  lunge(p) { const v = this.vol(p); this.tone(220, 900, 0.35, 'sawtooth', 0.08 * v, 0.2); this.burstN(0.4, 2500, 1.5, 0.3 * v, 'bandpass', 900); }
  zap(p) { const v = this.vol(p); this.tone(1800, 200, 0.25, 'square', 0.08 * v, 0.2); this.burstN(0.25, 5000, 1, 0.25 * v, 'highpass'); }
  roar(p, k = 1) { const v = Math.max(0.4, this.vol(p)) * k; this.tone(90, 45, 2.2, 'sawtooth', 0.22 * v, 0.8); this.tone(130, 60, 2.0, 'sawtooth', 0.12 * v, 0.8); this.burstN(2.0, 400, 1, 0.4 * v, 'lowpass', 120, 0.8); }
  spit() { this.tone(600, 1400, 0.4, 'triangle', 0.12, 0.5); }
  harpoon() { this.tone(900, 120, 0.25, 'sawtooth', 0.12, 0.2); this.burstN(0.3, 2400, 2, 0.2, 'bandpass', 600); }
  net() { this.burstN(0.6, 900, 0.8, 0.3, 'bandpass', 2500, 0.3); }
  netOpen() { this.tone(300, 600, 0.3, 'triangle', 0.1, 0.4); }
  clank() { this.tone(1200, 800, 0.12, 'square', 0.06, 0.4); this.tone(2400, 1900, 0.08, 'square', 0.04, 0.3); }
  clawMiss() { this.tone(500, 380, 0.15, 'triangle', 0.08, 0.2); }
  catch(isNew) {
    const notes = isNew ? [72, 76, 79, 84, 88] : [76, 83];
    notes.forEach((m, i) => setTimeout(() => this.tone(440 * Math.pow(2, (m - 69) / 12), 0, 0.9, 'sine', 0.09, 0.8), i * 70));
  }
  hurt() { this.tone(140, 60, 0.5, 'sawtooth', 0.2, 0.3); this.burstN(0.5, 600, 1, 0.5, 'lowpass', 150, 0.4); this.tone(1600, 1400, 0.6, 'sine', 0.03, 0.6); }
  bump(k) { this.burstN(0.4, 300, 1, Math.min(0.6, k * 0.06), 'lowpass', 80, 0.3); }
  creak() { this.burstN(1.2, 180 + Math.random() * 120, 12, 0.35, 'bandpass', 90 + Math.random() * 60, 0.6); }
  alarm() { this.tone(880, 860, 0.18, 'square', 0.05, 0.1); setTimeout(() => this.tone(660, 650, 0.18, 'square', 0.05, 0.1), 220); }
  upgrade() { [60, 67, 72, 79].forEach((m, i) => setTimeout(() => this.tone(440 * Math.pow(2, (m - 69) / 12), 0, 1.2, 'triangle', 0.1, 0.6), i * 90)); }
  dock() { this.tone(400, 800, 0.3, 'sine', 0.1, 0.5); setTimeout(() => this.tone(600, 1200, 0.4, 'sine', 0.1, 0.5), 160); }
  click() { this.tone(1400, 1000, 0.05, 'square', 0.03, 0); }
  blink() { this.tone(2000, 4000, 0.2, 'sine', 0.06, 0.8); }
  deny() { this.tone(220, 180, 0.2, 'square', 0.05, 0.1); }
  implode() { this.burstN(3, 1200, 0.5, 1, 'lowpass', 40, 0.9); this.tone(200, 30, 2.5, 'sawtooth', 0.3, 0.8); }
  victory() { [60, 64, 67, 72, 76, 79, 84].forEach((m, i) => setTimeout(() => this.tone(440 * Math.pow(2, (m - 69) / 12), 0, 3, 'triangle', 0.08, 1), i * 160)); }
}
