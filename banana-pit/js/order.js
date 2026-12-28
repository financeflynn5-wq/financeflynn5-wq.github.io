// The chalkboard at the desk: the amount and the size of the next drop.
const fmt = n => n.toLocaleString('en-US');
export const MAX = 1000000;
export class Order {
  constructor(world, onDrop, sound) { this.w = world; this.drop = onDrop; this.s = sound; this.amount = 100000; this.size = 1; this.inPit = 0; this.typing = false; this.blink = 0; this.dirty = true;
    const N = 512, c = new OffscreenCanvas(N, N), x = c.getContext('2d'), im = x.createImageData(N, N); for (let i = 0; i < N * N; i++) { const v = Math.random(); im.data[i * 4 + 3] = v < .22 ? 50 + Math.random() * 150 : v < .6 ? 28 : 0; } x.putImageData(im, 0, 0); this.grit = c; }
  setAmount(v) { v = Math.max(0, Math.min(MAX, Math.floor(v) || 0)); if (v !== this.amount) { this.amount = v; this.dirty = true; this.s.play('chalk'); } return v; }
  setSize(v) { v = Math.max(.5, Math.min(4, +v || 1)); if (v !== this.size) { this.size = v; this.dirty = true; } return v; }
  get cm() { return Math.round(20 * this.size); }
  get label() { const s = this.size; return s < .7 ? 'Baby' : s < .9 ? 'Small' : s < 1.2 ? 'Regular' : s < 1.8 ? 'Big' : s < 2.8 ? 'Giant' : 'Monster'; }
  draw() { if (!this.dirty) return; this.dirty = false; const cv = this.w.cv, x = cv.getContext('2d'), W = cv.width, H = cv.height; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H); x.textAlign = 'center'; x.textBaseline = 'alphabetic'; const wht = 'rgba(243,240,228,.96)', yel = 'rgba(255,222,92,.98)', dim = 'rgba(243,240,228,.72)';
    // smears where older orders were wiped off
    for (let i = 0; i < 9; i++) { x.fillStyle = `rgba(230,230,220,${.012 + .012 * (i % 3)})`; x.beginPath(); x.ellipse(W * (.3 + .4 * ((i * .37) % 1)), 380 + i * 95, 330, 60, -.12, 0, 7); x.fill(); }
    const T = (t, y, px, col, font = "'Cabin Sketch'", w = 860) => { x.font = `700 ${px}px ${font}, 'Chalkduster', 'Segoe Print', cursive`; const m = x.measureText(t).width; const k = Math.min(1, w / m); x.save(); x.translate(W / 2, y); x.scale(k, k); x.fillStyle = col; x.fillText(t, 0, 0); x.restore(); return m * k; };
    const line = (y, a, b) => { x.strokeStyle = dim; x.lineWidth = 5; x.lineCap = 'round'; x.beginPath(); x.moveTo(a, y); x.quadraticCurveTo(W / 2, y - 9, b, y + 3); x.stroke(); };
    T('BANANAS', 190, 178, wht); line(238, 150, 874); T('How many?', 372, 92, dim, "'Gaegu'"); const s = this.amount ? fmt(this.amount) : '0'; const w = T(s, 580, 205, yel); line(625, 512 - Math.max(150, w / 2 + 20), 512 + Math.max(150, w / 2 + 20));
    T('What size?', 790, 92, dim, "'Gaegu'"); T(`${this.label}, ${this.cm} cm`, 1240, 122, wht, "'Gaegu'");
    // banana drawn to scale
    const L = 90 + 175 * Math.sqrt(this.size), t = L * .20; x.save(); x.translate(W / 2, 1000 - L * .10); x.strokeStyle = yel; x.fillStyle = 'rgba(255,222,92,.20)'; x.lineWidth = 9; x.lineJoin = 'round'; x.beginPath(); x.moveTo(-L, -L * .24); x.quadraticCurveTo(-L * .55, L * .42, 0, L * .42); x.quadraticCurveTo(L * .60, L * .42, L * .92, -L * .16); x.lineTo(L * 1.02, -L * .36); x.lineTo(L * .93, -L * .38); x.quadraticCurveTo(L * .74, -L * .10, L * .52, L * .02); x.quadraticCurveTo(0, t * .62, -L * .62, -L * .06); x.quadraticCurveTo(-L * .85, -L * .16, -L, -L * .24); x.closePath(); x.fill(); x.stroke(); x.lineWidth = 5; x.beginPath(); x.moveTo(-L * .8, -L * .08); x.quadraticCurveTo(-L * .1, L * .34, L * .70, L * .02); x.stroke(); x.restore();
    if (this.inPit) T(`${fmt(this.inPit)} in the pit`, 1430, 92, dim, "'Gaegu'"); else T('Push the red button', 1430, 92, dim, "'Gaegu'");
    x.globalCompositeOperation = 'destination-out'; x.fillStyle = x.createPattern(this.grit, 'repeat'); x.fillRect(0, 0, W, H); this.w.ct.image.data.set(x.getImageData(0, 0, W, H).data); this.w.ct.needsUpdate = true; }
}
