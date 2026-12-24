// Workbench, loaded only when the address ends in #stats. Extra words after a dash:
//   cold   give every shader a new identity so the browser's shader cache can't help
//   hold   a tapped movement key stays down for a second and a half (for remote testing)
//   free   run the loop from a timer, for when the window is covered and the browser stops offering frames
//   soon   bring the ending forward to five seconds in
//   tour   a new place every five seconds
//   bench  visit a list of places at 2560x1440 and report what each costs, waiting for the card every frame
// name, x, z, yaw
const SPOTS = [['camp', -22, 326, 2.9], ['meadow', -60, 190, 3.4], ['lake', 60, 30, 3.3], ['disc', 90, 130, 2.7], ['garden', 270, 130, 2.0], ['terraces', 380, 90, 1.9], ['parasols', -400, 60, 4.4], ['canyon', -400, -270, 3.1], ['crystals', -262, -520, 3.1], ['flats', 360, -700, 3.4], ['wall', 0, 900, 0]];

const words = location.hash.slice(1).split('-');
export const has = (w) => words.includes(w);
let box; const lines = {};
const put = (k, t) => { lines[k] = t; box.textContent = Object.values(lines).filter(Boolean).join('\n'); };

export function hookContext(gl) {
  box = document.createElement('pre'); box.style.cssText = 'position:fixed;left:12px;top:12px;margin:0;z-index:60;font:12px/1.4 monospace;background:#000b;padding:8px;pointer-events:none;max-height:96vh;overflow:hidden'; document.body.append(box);
  const e = gl.getExtension('WEBGL_debug_renderer_info'); put('gpu', e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'gpu unknown');
  if (has('cold')) { const src = gl.shaderSource.bind(gl); gl.shaderSource = (s, t) => src(s, t.replace(/void main\(\s*(void)?\s*\)\s*\{/, (m) => `${m} if(${gl.getShaderParameter(s, gl.SHADER_TYPE) === gl.FRAGMENT_SHADER ? 'gl_FragCoord.x' : 'float(gl_VertexID)'}<-${(1 + Math.random() * 9e4).toFixed(3)}) return;`)); }
}

/** which shaders kept us waiting */
export function watchPrograms(programs) {
  const t0 = performance.now(), done = new Map(); const nameOf = (p) => { const k = p.cacheKey.split('-'), v = k.find((s) => /^[vd][a-zA-Z0-9]+$/.test(s) && s.length < 16); return `${p.name || p.type}${v ? ' ' + v : ''} ${p.cacheKey.length}`; };
  return { tick() { for (const p of programs) if (!done.has(p) && p.isReady()) done.set(p, performance.now() - t0); }, end() { const a = [...done].sort((x, y) => y[1] - x[1]); put('prog', `${a.length} programs; last: ` + a.slice(0, has('cold') ? 14 : 1).map(([p, t]) => `${nameOf(p)} ${(t / 1000).toFixed(1)}`).join('\n  ')); } };
}

export class Stats {
  constructor(A) { this.A = A; this.f = []; this.clock = new GpuClock(A.renderer.getContext()); const draw = A.render; A.render = () => { this.clock.begin(); draw(); this.clock.end(); }; this.pulse(); put('boot', `ready in ${(A.bootMs / 1000).toFixed(1)} s (${A.laps})`); if (has('hold')) { const I = A.input, T = {}; addEventListener('keyup', (e) => { if (/Key[WASD]|Arrow|Shift/.test(e.code)) { I.k[e.code] = 1; clearTimeout(T[e.code]); T[e.code] = setTimeout(() => { I.k[e.code] = 0; }, 1500); } }); } if (has('free')) { A.free = true; setInterval(() => A.frame(performance.now()), 15); } if (has('soon')) { const b = setInterval(() => { if (A.game.on && A.game.T > 5) { clearInterval(b); A.twist.begin(); } }, 200); } if (has('tour')) { let i = 0; setInterval(() => { if (!A.game.on) return; const [, x, z, yaw] = SPOTS[i++ % SPOTS.length]; A.twist.T = -1e9; A.rover.place(x, z, yaw); A.player.first = true; A.player.yaw = yaw; }, 5000); } if (has('bench')) this.bench(); }
  /** is it us, or is the browser holding frames back because the window is covered? */
  pulse() { let n = 0; const f = () => { n++; requestAnimationFrame(f); }; f(); setInterval(() => { put('pulse', `${n} frames offered in the last second, page ${document.visibilityState}${document.hasFocus() ? ', focused' : ''}`); this.n1 = n; n = 0; }, 1000); }
  frame(ms, cpu) {
    this.f.push([ms, cpu, this.clock.ms]); if (this.f.length < 60) return; const F = this.f; this.f = []; const col = (i) => F.map((f) => f[i]).sort((p, q) => p - q), a = col(0), c = col(1), g = col(2), L = this.A.level(), i = this.A.renderer.info.render;
    this.last = { fps: Math.round(60000 / a.reduce((p, v) => p + v, 0)), med: a[30], worst: a[59], cpu: c[30], gpu: g[30], calls: i.calls, tris: i.triangles };
    const s = this.last; put('now', `${s.fps} fps  median ${s.med.toFixed(1)}  worst ${s.worst.toFixed(1)}  cpu ${s.cpu.toFixed(1)}  gpu ${s.gpu.toFixed(1)} ms`); put('lvl', `${L.choice}/${L.level} x${L.dyn.toFixed(2)}  ${L.W}x${L.H}  dpr ${devicePixelRatio}  ${s.calls} calls  ${(s.tris / 1e6).toFixed(2)} M tris`); const I = this.A.input, p = this.A.player.pos; put('in', `mouse ${I.locked ? 'locked' : I.free ? 'free (lock refused)' : 'not locked'}, ${this.A.player.mode} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}, ${this.A.snd.c ? 'sound ' + this.A.snd.c.state : 'no sound yet'}`);
  }
  async bench() {
    const A = this.A, gl = A.renderer.getContext(), px = new Uint8Array(4), nap = (t) => new Promise((r) => setTimeout(r, t)); await nap(500); A.free = true; A.fixed = [2560, 1440]; A.begin(); A.twist.T = -1e9; let out = 'bench, 2560x1440, ms per frame';
    for (const lv of ['high', 'ultra']) { A.setLevel(lv); out += `\n  ${lv} (${A.W}x${A.H})`; for (const [n, x, z, yaw] of SPOTS) { A.rover.place(x, z, yaw); A.player.first = true; A.player.yaw = yaw; const cpu = [], all = []; for (let i = 0; i < 60; i++) { const t = performance.now(); A.game.tick(1 / 60); A.render(); const c = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 25) { cpu.push(c - t); all.push(performance.now() - t); } if (i % 10 === 9) await nap(0); } const m = (a) => a.sort((p, q) => p - q)[a.length >> 1].toFixed(1).padStart(5), i = A.renderer.info.render; out += `\n    ${n.padEnd(10)} cpu ${m(cpu)}  with gpu ${m(all)}  worst ${all[all.length - 1].toFixed(0).padStart(3)}  ${i.calls} calls ${(i.triangles / 1e6).toFixed(1)} M`; put('bench', out); } }
    A.fixed = null; A.setLevel('high'); A.free = has('free');
  }
}

/** GPU time per frame, when the browser lets us ask */
class GpuClock {
  constructor(gl) { this.gl = gl; this.e = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.ms = 0; this.n = 0; }
  begin() { if (!this.e || this.q || this.n++ % 6) return; this.q = this.gl.createQuery(); this.gl.beginQuery(this.e.TIME_ELAPSED_EXT, this.q); this.open = 1; }
  end() { if (this.open) { this.gl.endQuery(this.e.TIME_ELAPSED_EXT); this.open = 0; } else if (this.q && this.gl.getQueryParameter(this.q, this.gl.QUERY_RESULT_AVAILABLE)) { const t = this.gl.getQueryParameter(this.q, this.gl.QUERY_RESULT) / 1e6, bad = this.gl.getParameter(this.e.GPU_DISJOINT_EXT); this.gl.deleteQuery(this.q); this.q = null; if (!bad && t > 0) this.ms = this.ms ? this.ms + (t - this.ms) * .12 : t; } }
}
