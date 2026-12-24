// Small synthesised sounds plus the music track.
const Sound = (() => {
  let ac, out, squeak, noiseBuf, music, musicOn = true;
  try { musicOn = localStorage.getItem('mp-music') !== '0'; } catch {}
  function init() {
    if (ac) { ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    out = ac.createGain(); out.gain.value = 0.5; out.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // the dry-erase squeak: rubbed noise and a thin whistle that follow the speed of the pen
    const n = ac.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 1.4;
    const ng = ac.createGain(); ng.gain.value = 0;
    const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = 1500;
    const og = ac.createGain(); og.gain.value = 0;
    n.connect(bp).connect(ng).connect(out); o.connect(og).connect(out); n.start(); o.start();
    squeak = { ng, og, o, bp };
    music = new Audio('music.mp3'); music.loop = true; music.volume = 0.32;
    if (musicOn) music.play().catch(() => {});
  }
  function pen(speed) { // speed 0..1
    if (!ac) return; const t = ac.currentTime;
    squeak.ng.gain.setTargetAtTime(speed * 0.10, t, 0.02);
    squeak.og.gain.setTargetAtTime(speed > 0.55 ? (speed - 0.55) * 0.05 : 0, t, 0.03);
    squeak.o.frequency.setTargetAtTime(1300 + speed * 900, t, 0.04);
    squeak.bp.frequency.setTargetAtTime(1800 + speed * 1700, t, 0.04);
  }
  function tone(type, f0, f1, dur, vol, delay = 0) {
    if (!ac) return; const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(f0, f1, dur, vol) {
    if (!ac) return; const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.4); s.stop(t + dur);
  }
  const note = f => { tone('triangle', f, f, 0.42, 0.34); tone('sine', f * 2, f * 2, 0.3, 0.08); };
  const fx = {
    jump: () => tone('triangle', 280, 640, 0.16, 0.25),
    land: () => noise(700, 120, 0.09, 0.25),
    warn: () => { tone('square', 880, 880, 0.07, 0.06); tone('square', 880, 880, 0.07, 0.06, 0.13); },
    whoosh: () => noise(500, 3200, 0.4, 0.14),
    boing: () => { tone('sine', 190, 620, 0.12, 0.4); tone('sine', 560, 240, 0.22, 0.25, 0.1); },
    tock: () => tone('sine', 300, 150, 0.08, 0.2),
    boom: () => { noise(2400, 90, 0.5, 0.7); tone('sine', 130, 40, 0.35, 0.5); },
    drop: (n = 0) => { const f = 620 * 2 ** ([0, 2, 4, 7, 9, 12][n % 6] / 12); tone('sine', f, f * 1.5, 0.12, 0.2); },
    ouch: () => { tone('sawtooth', 900, 320, 0.35, 0.14); tone('sawtooth', 940, 300, 0.38, 0.1); },
    stretch: () => tone('sawtooth', 130, 420, 0.22, 0.07),
    snap: () => { tone('triangle', 520, 130, 0.1, 0.3); noise(2500, 500, 0.05, 0.15); },
    growl: () => { tone('sawtooth', 120, 62, 0.5, 0.22); tone('square', 92, 48, 0.55, 0.1); },
    snip: () => { tone('square', 2100, 1500, 0.03, 0.05); tone('square', 1700, 2300, 0.03, 0.05, 0.05); },
    charge: () => tone('sawtooth', 160, 900, 0.95, 0.07),
    zap: () => { tone('sawtooth', 1400, 180, 0.7, 0.13); noise(5000, 900, 0.6, 0.18); },
    pop: () => { tone('sine', 520, 170, 0.09, 0.22); noise(1800, 600, 0.05, 0.1); },
    star: () => [784, 988, 1319].forEach((f, i) => tone('triangle', f, f, 0.16, 0.26, i * 0.07)),
    bell: () => { tone('sine', 1320, 1318, 1.4, 0.22); tone('sine', 2650, 2640, 0.8, 0.1); tone('triangle', 3950, 3940, 0.3, 0.05); },
    win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.24, 0.3, i * 0.12)),
    meow: () => { tone('sawtooth', 520, 880, 0.16, 0.07); tone('triangle', 520, 880, 0.16, 0.16); tone('sawtooth', 880, 430, 0.34, 0.06, 0.15); tone('triangle', 880, 430, 0.34, 0.16, 0.15); },
    dry: () => noise(900, 700, 0.06, 0.12),
    end: () => [523, 440, 349, 262].forEach((f, i) => tone('triangle', f, f * 0.98, 0.3, 0.25, i * 0.17)),
  };
  return { note, init, pen, fx,
    pause(p) { if (!ac) return; pen(0); if (p) music.pause(); else if (musicOn) music.play().catch(() => {}); },
    toggleMusic() { musicOn = !musicOn; try { localStorage.setItem('mp-music', musicOn ? '1' : '0'); } catch {} if (music) musicOn ? music.play().catch(() => {}) : music.pause(); return musicOn; } };
})();
