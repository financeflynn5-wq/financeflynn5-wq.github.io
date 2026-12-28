// Enigma mathematics, exactly as the machines saw it. Letters are 0..25 (A..Z).
export const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const L = c => AZ.indexOf(c);
export const mod = (n, m = 26) => ((n % m) + m) % m;

// drumOffset: how far the bombe drum's letter ring sits from the Enigma wheel core.
// colour: the wartime drum colour code.
export const WHEELS = {
  I:    { wiring: 'EKMFLGDQVZNTOWYHXUSPAIBRCJ', notch: 'Q',  off: 0,  colour: 0xa00808, name: 'red' },
  II:   { wiring: 'AJDKSIRUXBLHWTMCQGZNPYFVOE', notch: 'E',  off: 0,  colour: 0x32060c, name: 'maroon' },
  III:  { wiring: 'BDFHJLCPRTXVZNYEIWGAKMUSQO', notch: 'V',  off: 0,  colour: 0x06301a, name: 'green' },
  IV:   { wiring: 'ESOVPZJAYQUIRHXLNFTGKDCMWB', notch: 'J',  off: -1, colour: 0xd9a400, name: 'yellow' },
  V:    { wiring: 'VZBRGITYUPSDNHLXAWMJQOFECK', notch: 'Z',  off: -2, colour: 0x742a0c, name: 'brown' },
  VI:   { wiring: 'JPGVOUMFYQBENHZRDKASXLICTW', notch: 'ZM', off: 0, colour: 0x072c86, name: 'cobalt' },
  VII:  { wiring: 'NZJHGRCXMYSWBOUFAIVLPEKQDT', notch: 'ZM', off: 0, colour: 0x060607, name: 'jet black' },
  VIII: { wiring: 'FKQHTLXOCBJSPDZRAMEWNIUYGV', notch: 'ZM', off: 0, colour: 0x9aa0a4, name: 'silver' },
};
export const WHEEL_NAMES = Object.keys(WHEELS);
for (const w of Object.values(WHEELS)) {
  w.fwd = Int8Array.from(w.wiring, L);
  w.inv = new Int8Array(26);
  w.fwd.forEach((v, i) => (w.inv[v] = i));
}
export const UKW_B = Int8Array.from('YRUHQSLDPXNGOKMIEBFZCWVJAT', L);

// One un-steckered scrambler: slow/left, middle, right wheel cores at positions l, m, r.
export function scramble(order, l, m, r, x) {
  const [A, B, C] = order;
  x = mod(C.fwd[mod(x + r)] - r);
  x = mod(B.fwd[mod(x + m)] - m);
  x = mod(A.fwd[mod(x + l)] - l);
  x = UKW_B[x];
  x = mod(A.inv[mod(x + l)] - l);
  x = mod(B.inv[mod(x + m)] - m);
  return mod(C.inv[mod(x + r)] - r);
}
export const wheels = names => names.map(n => WHEELS[n]);

export function plugboard(pairs) {
  const p = Int8Array.from({ length: 26 }, (_, i) => i);
  for (const s of pairs) { const a = L(s[0]), b = L(s[1]); p[a] = b; p[b] = a; }
  return p;
}

// Full service Enigma with stepping, including the middle wheel's double step.
export class Enigma {
  constructor({ order, rings, start, plugs = [] }) {
    this.names = order; this.w = wheels(order);
    this.rings = [...rings].map(L); this.pos = [...start].map(L);
    this.pb = plugboard(plugs);
  }
  step() {
    const [a, b, c] = this.w, p = this.pos;
    const atM = b.notch.includes(AZ[p[1]]), atR = c.notch.includes(AZ[p[2]]);
    let turned = false;
    if (atM) { p[0] = mod(p[0] + 1); p[1] = mod(p[1] + 1); turned = true; }
    else if (atR) { p[1] = mod(p[1] + 1); turned = true; }
    p[2] = mod(p[2] + 1);
    return turned;
  }
  key(x) {
    this.turned = this.step();
    const [l, m, r] = this.pos.map((v, i) => mod(v - this.rings[i]));
    return this.pb[scramble(this.w, l, m, r, this.pb[x])];
  }
  text(s) { return [...s].map(c => AZ[this.key(L(c))]).join(''); }
}
