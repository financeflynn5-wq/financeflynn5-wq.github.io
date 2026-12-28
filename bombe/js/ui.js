// Paper and lettering: menu diagram, job card, dialogs.
import { AZ, WHEELS } from './enigma.js';
export const $ = s => document.querySelector(s);
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const css = n => '#' + n.toString(16).padStart(6, '0');

// lay the menu out so that links cross as little as possible
export function layout(menu) {
  if (menu.pos) return menu.pos;
  if (menu.demo) return (menu.pos = { N: [3, 0], L: [1, 1], G: [2, 1], E: [3, 1], U: [4, 1], H: [0, 2], Z: [1, 2], R: [2, 2], V: [3, 2], A: [2, 3], S: [3, 3] });
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, L = menu.letters, E = menu.links; let best = null;
  for (let k = 0; k < 60; k++) {
    const p = Object.fromEntries(L.map(l => [l, [rnd() * 5, rnd() * 3.4]]));
    for (let it = 0; it < 220; it++) {
      const f = Object.fromEntries(L.map(l => [l, [0, 0]])), step = .09 * (1 - it / 240);
      for (const a of L) for (const b of L) if (a < b) { const dx = p[a][0] - p[b][0], dy = p[a][1] - p[b][1], d = Math.hypot(dx, dy) + .01, q = 1.3 / (d * d); f[a][0] += dx / d * q; f[a][1] += dy / d * q; f[b][0] -= dx / d * q; f[b][1] -= dy / d * q; }
      for (const e of E) { const a = e.from, b = e.to, dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1], d = Math.hypot(dx, dy) + .01, q = (d - 1.1) * 1.4; f[a][0] += dx / d * q; f[a][1] += dy / d * q; f[b][0] -= dx / d * q; f[b][1] -= dy / d * q; }
      for (const l of L) { const m = Math.hypot(...f[l]) || 1, q = Math.min(m, 2) * step; p[l][0] += f[l][0] / m * q; p[l][1] += f[l][1] / m * q * .8; }
    }
    let x = 0; const ccw = (a, b, c) => (c[1] - a[1]) * (b[0] - a[0]) > (b[1] - a[1]) * (c[0] - a[0]);
    for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) { const [a, b, c, d] = [E[i].from, E[i].to, E[j].from, E[j].to]; if (new Set([a, b, c, d]).size < 4) continue; if (ccw(p[a], p[c], p[d]) !== ccw(p[b], p[c], p[d]) && ccw(p[a], p[b], p[c]) !== ccw(p[a], p[b], p[d])) x++; }
    if (!best || x < best.x) best = { x, p }; if (!x) break;
  }
  return (menu.pos = best.p);
}
export function placed(menu, w, h, pad) {
  const p = layout(menu), xs = Object.values(p).map(v => v[0]), ys = Object.values(p).map(v => v[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return Object.fromEntries(Object.entries(p).map(([l, [x, y]]) => [l, [pad + (x - x0) / (x1 - x0 || 1) * (w - 2 * pad), pad + (y - y0) / (y1 - y0 || 1) * (h - 2 * pad)]]));
}
export function edges(menu, p) {                    // parallel links are bowed apart
  const seen = {}; return menu.links.map((e, i) => { const k = [e.from, e.to].sort().join(''), n = (seen[k] = (seen[k] || 0) + 1), tot = menu.links.filter(f => [f.from, f.to].sort().join('') === k).length, off = (n - (tot + 1) / 2) * 34, [a, b] = [k[0], k[1]].map(l => p[l]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { a, b, n: i + 1, pos: e.pos, c: [mx - (b[1] - a[1]) / d * off, my + (b[0] - a[0]) / d * off] }; });
}
export function drawGraph(svg, menu) {
  const p = placed(menu, 340, 250, 30);
  svg.innerHTML = edges(menu, p).map(e => { const tx = (e.a[0] + e.b[0]) / 4 + e.c[0] / 2, ty = (e.a[1] + e.b[1]) / 4 + e.c[1] / 2; return `<path d="M${e.a} Q${e.c} ${e.b}" fill="none" stroke="#1d1a15" stroke-width="1.8"/><rect x="${tx - 9}" y="${ty - 8}" width="18" height="16" fill="#efe5ca"/><text class="n" x="${tx}" y="${ty}">${e.n}</text>`; }).join('') +
    menu.letters.map(l => `<g><circle cx="${p[l][0]}" cy="${p[l][1]}" r="13" fill="${l === menu.input ? '#9c1519' : '#e6dabb'}" stroke="#1d1a15" stroke-width="1.6"/><circle data-live="${l}" cx="${p[l][0]}" cy="${p[l][1]}" r="17.5" fill="none" stroke="#e2551a" stroke-width="4.5" stroke-dasharray="0 200" transform="rotate(-90 ${p[l][0]} ${p[l][1]})"/><text x="${p[l][0]}" y="${p[l][1] + .5}" ${l === menu.input ? 'style="fill:#fff4df"' : ''}>${l}</text></g>`).join('');
}
export function chalk(board, job) {                 // the same menu in chalk on the hut wall
  const { c, t } = board, g = c.getContext('2d'), W = c.width, H = c.height, m = job.menu; g.fillStyle = '#17201b'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(210,220,205,${Math.random() * .035})`; g.lineWidth = 20 + Math.random() * 60; g.beginPath(); const y = Math.random() * H; g.moveTo(Math.random() * W, y); g.lineTo(Math.random() * W, y + (Math.random() - .5) * 200); g.stroke(); }
  const ch = 'rgba(236,236,222,.90)'; g.fillStyle = g.strokeStyle = ch; g.lineCap = 'round'; g.textBaseline = 'middle';
  const n = Math.min(job.crib.length, 22), px = Math.min(62, 1400 / n), x0 = 60; g.textAlign = 'center'; g.font = `700 ${px * .82}px "Courier Prime","Courier New",monospace`;
  for (let i = 0; i < n; i++) { const x = x0 + px * (i + .5); g.fillStyle = 'rgba(236,236,222,.55)'; g.font = `400 ${px * .42}px "Courier Prime",monospace`; g.fillText(i + 1, x, 48); g.font = `700 ${px * .82}px "Courier Prime",monospace`; g.fillStyle = ch; g.fillText(job.cipher[job.at + i], x, 98); g.fillStyle = '#f0c987'; g.fillText(job.crib[i], x, 162); }
  g.strokeStyle = 'rgba(236,236,222,.4)'; g.lineWidth = 2; g.beginPath(); g.moveTo(50, 208); g.lineTo(W - 50, 208); g.stroke();
  const p = placed(m, W * .66, H - 250, 70); for (const l in p) p[l] = [p[l][0] + 20, p[l][1] + 230]; const off = edges(m, p); g.lineWidth = 5; g.strokeStyle = ch;
  for (const e of off) { const k = 2.2, c1 = [(e.a[0] + e.b[0]) / 2 + (e.c[0] - (e.a[0] + e.b[0]) / 2) * k, (e.a[1] + e.b[1]) / 2 + (e.c[1] - (e.a[1] + e.b[1]) / 2) * k]; g.beginPath(); g.moveTo(...e.a); g.quadraticCurveTo(...c1, ...e.b); g.stroke(); const x = (e.a[0] + e.b[0]) / 4 + c1[0] / 2, y = (e.a[1] + e.b[1]) / 4 + c1[1] / 2; g.fillStyle = '#17201b'; g.fillRect(x - 24, y - 20, 48, 40); g.fillStyle = '#f0c987'; g.font = '700 34px "Courier Prime",monospace'; g.fillText(e.n, x, y); }
  for (const l of m.letters) { g.fillStyle = '#17201b'; g.beginPath(); g.arc(...p[l], 36, 0, 7); g.fill(); g.strokeStyle = l === m.input ? '#e98d7c' : ch; g.lineWidth = 5; g.stroke(); g.fillStyle = ch; g.font = '700 44px "Cabin","Gill Sans",sans-serif'; g.fillText(l, p[l][0], p[l][1] + 3); }
  g.textAlign = 'left'; const X = W * .72; g.font = '700 40px "Cabin","Gill Sans",sans-serif'; g.fillStyle = ch; g.fillText('Wheel orders', X, 270); g.font = '700 40px "Courier Prime",monospace'; job.orders.forEach((o, i) => g.fillText(`${i + 1}  ${o.join(' ')}`, X, 330 + i * 54));
  g.font = '700 40px "Cabin","Gill Sans",sans-serif'; g.fillText(`Input at ${m.input}`, X, 530); g.font = '700 36px "Courier Prime",monospace'; job.stops.slice(-7).forEach((s, i) => { g.fillStyle = s.status === 'good' ? '#a9d39a' : ch; const T = `${s.ind} : ${s.letters.join('')}`; g.fillText(T, X, 600 + i * 50); if (s.status === 'false') { g.strokeStyle = '#e98d7c'; g.lineWidth = 4; g.beginPath(); g.moveTo(X - 6, 600 + i * 50); g.lineTo(X + g.measureText(T).width + 6, 596 + i * 50); g.stroke(); } });
  t.needsUpdate = true;
}
export const chip = w => `<i style="background:${css(WHEELS[w].colour)}" title="Wheel ${w}"></i>`;
let tt; export function toast(html, ms = 3200) { const t = $('#toast'); t.innerHTML = html; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), ms); }
