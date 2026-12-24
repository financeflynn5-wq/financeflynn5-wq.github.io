'use strict';
// ---------- two art styles: whiteboard and chalkboard ----------
// Every colour in the game is written for the whiteboard. On the chalkboard the canvas swaps each one as it is set:
// black ink turns into white chalk, white paper into the dark board, and red, blue and teal get lighter. body = the guy himself, who is white all over.
const Chalk = (() => {
  const c2 = document.getElementById('c').getContext('2d'), P = CanvasRenderingContext2D.prototype, memo = [new Map(), new Map()];
  const BOARD = [27, 32, 31], WHITE = [241, 239, 229], EXACT = { '#23282b': '#f1efe5', '#fff': '#1f2524', '#fdfefe': '#1b201f', '#0b8f8a': '#62dccb', '#d2323c': '#ff7d7a', '#2b62c4': '#8dbcff', '#e8590c': '#ff9a4d', '#33474d': '#33474d', '#0026ff': '#7ba4ff', '#dad4ef': '#9a8bd0', '#f4edca': '#c9a86a' };
  const me = { on: false, body: false, tint, set, colors: { bg: '#1b201f' } };
  function rgb(s) {
    if (s[0] === '#') { const h = s.length === 4 ? s.replace(/[0-9a-f]/gi, '$&$&') : s; return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 1]; }
    const m = /^rgba?\(([^)]*)\)/.exec(s); if (!m) return null; const v = m[1].split(',').map(Number); return [v[0], v[1], v[2], v[3] === undefined ? 1 : v[3]];
  }
  function swap(s) {
    if (EXACT[s]) return EXACT[s]; const v = rgb(s); if (!v) return s; const a = Math.max(v[0], v[1], v[2]) / 255, b = Math.min(v[0], v[1], v[2]) / 255, l = (a + b) / 2, sat = a - b; let o;
    if (sat < 0.16) o = BOARD.map((q, i) => q + (WHITE[i] - q) * (1 - l) ** 0.85); // greys turn round
    else if (l > 0.8) o = v.slice(0, 3).map((q, i) => BOARD[i] + (q - BOARD[i]) * 0.38); // pale fills become dim ones
    else if (l < 0.6) { const k = (0.66 - l) / (1 - l); o = v.slice(0, 3).map(q => q + (255 - q) * k); } else o = v.slice(0, 3);
    return `rgba(${o.map(Math.round).join()},${v[3]})`;
  }
  function tint(s) {
    if (!me.on || typeof s !== 'string') return s; if (me.body) return s === '#fff' ? '#f1efe5' : s === '#23282b' ? '#1b201f' : s;
    let q = memo[0].get(s); if (!q) { q = swap(s); if (memo[0].size > 900) memo[0].clear(); memo[0].set(s, q); } return q;
  }
  for (const k of ['fillStyle', 'strokeStyle']) { const d = Object.getOwnPropertyDescriptor(P, k); Object.defineProperty(c2, k, { get() { return d.get.call(c2); }, set(v) { d.set.call(c2, tint(v)); } }); }
  const stop = CanvasGradient.prototype.addColorStop; CanvasGradient.prototype.addColorStop = function (o, c) { stop.call(this, o, tint(c)); };
  // the grain of the chalk: specks of board over everything that is drawn on it
  let grain = null, dust = null;
  function tile(n, fn) { const q = document.createElement('canvas'); q.width = q.height = n; fn(q.getContext('2d'), n); return q; }
  me.back = (x0, y0, w, h, cam) => { // board with the clouds of wiped-off chalk; they move along with the board
    c2.fillStyle = '#fdfefe'; c2.fillRect(x0, y0, w, h);
    if (!dust) dust = c2.createPattern(tile(1024, (x, n) => { let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647; x.lineCap = 'round'; for (let i = 0; i < 60; i++) { const X = r() * n, Y = r() * n, a = r() * 0.7 - 0.35, L = 120 + r() * 260, W = 26 + r() * 60; for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) { x.save(); x.translate(X + dx, Y + dy); x.rotate(a); const g = x.createLinearGradient(0, -W, 0, W); g.addColorStop(0, 'rgba(241,239,229,0)'); g.addColorStop(0.5, `rgba(241,239,229,${0.035 + r() * 0.055})`); g.addColorStop(1, 'rgba(241,239,229,0)'); x.fillStyle = g; x.fillRect(-L, -W, L * 2, W * 2); x.restore(); } } }), 'repeat');
    c2.save(); c2.beginPath(); c2.rect(x0, y0, w, h); c2.clip(); c2.translate(-cam, 0); c2.fillStyle = dust; c2.fillRect(cam + x0, y0, w, h); c2.restore();
  };
  me.grain = (x0, y0, w, h, cam) => {
    if (!grain) grain = c2.createPattern(tile(256, (x, n) => { const d = x.createImageData(n, n); let s = 11; for (let i = 0; i < n * n; i++) { s = s * 16807 % 2147483647; const v = s / 2147483647; d.data[i * 4] = BOARD[0]; d.data[i * 4 + 1] = BOARD[1]; d.data[i * 4 + 2] = BOARD[2]; d.data[i * 4 + 3] = v > 0.62 ? (v - 0.62) * 330 : 0; } x.putImageData(d, 0, 0); }), 'repeat');
    c2.save(); c2.setTransform(dpr * scale, 0, 0, dpr * scale, 0, offY * dpr * scale); c2.translate(-cam, 0); c2.fillStyle = grain; c2.fillRect(cam + x0, y0, w, h); c2.restore();
  };
  me.sprites = (im, tones, sheets) => { // Flynn's pencil pictures, turned round: light lines on a dark body
    const make = c => { const q = document.createElement('canvas'); q.width = im.width; q.height = im.height; const x = q.getContext('2d'), op = (m, f) => { x.globalCompositeOperation = m; x.fillStyle = f; x.fillRect(0, 0, q.width, q.height); };
      x.drawImage(im, 0, 0); op('difference', '#fff'); op('color-dodge', '#262626'); op('multiply', c); op('lighten', '#1f2524'); x.globalCompositeOperation = 'destination-in'; x.drawImage(im, 0, 0); return q; };
    me.dark = { ink: make('#f1efe5') }; for (const [k, c] of tones) me.dark[k] = make(EXACT[c]); me.light = { ...sheets }; if (me.on) Object.assign(sheets, me.dark); me.sheets = sheets;
  };
  me.words = s => me.on && /marker|Marker|your ink/.test(s) ? s.replace('Marker is dry! Let go to refill', 'Chalk is used up! Let go to refill').replace('Ink drops refill the marker', 'These drops refill the chalk').replace('Three markers', 'Three chalks').replace('steals your ink', 'steals your chalk').replace('next marker', 'next chalk').replace('hears your marker', 'hears your chalk') : s;
  function set(on, keep) {
    me.on = on; document.documentElement.classList.toggle('chalk', on); if (me.sheets) Object.assign(me.sheets, on ? me.dark : me.light); if (keep) try { localStorage.setItem('mp-style', on ? 'chalk' : 'white'); } catch {}
    document.querySelectorAll('[data-style]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.style === 'chalk') === on)));
  }
  let was = null; try { was = localStorage.getItem('mp-style'); } catch {}
  set(was === 'chalk'); document.querySelectorAll('[data-style]').forEach(b => b.addEventListener('click', () => { set(b.dataset.style === 'chalk', true); b.blur(); }));
  addEventListener('keydown', e => { if (e.code === 'KeyC' && !e.repeat && !e.ctrlKey && !e.metaKey) set(!me.on, true); });
  return me;
})();
