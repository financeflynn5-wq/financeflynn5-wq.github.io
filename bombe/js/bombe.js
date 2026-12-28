// The electrical and logical side of the Turing-Welchman Bombe.
// Nothing here knows an answer in advance: current is traced through whatever drums and cables
// are physically fitted, and the machine stops when the test register is not fully live.
import { AZ, L, mod, WHEELS, scramble, wheels, UKW_B, Enigma, plugboard } from './enigma.js';

export const CYCLES = 676, SENSE = 26, CARRY = 13, POINTS = 39;   // the "39 point" machine
export const TICK = 60 / (65 * POINTS);                            // seconds per point at 65 carries a minute
export const GROUPS = 5, PER_GROUP = 5;

export class Bombe {
  constructor() {
    // drum index = scrambler * 3 + row (0 top/fast, 1 middle, 2 bottom/slow); scrambler 0..35, twelve per bank
    this.drums = Array.from({ length: 108 }, () => ({ wheel: null, set: 25 }));
    this.cables = [];              // {a, b} jack ids
    this.bridges = new Set();      // scrambler s: OUT s joined to IN s+1
    this.chain = [false, false, false, false];
    this.keys = Array.from({ length: 4 }, () => new Array(26).fill(false));
    this.carry = true;
    this.cycle = 0; this.tick = 0;
    this.dirty = true; this.permCycle = -1;
  }
  touch() { this.dirty = true; this.permCycle = -1; }

  // --- wiring -------------------------------------------------------------
  // jacks: E{s}.I  E{s}.O  D{bank}.{letter}  C{bank}.{0..24}  X{chain}
  static jacks() {
    const j = [];
    for (let s = 0; s < 36; s++) j.push(`E${s}.I`, `E${s}.O`);
    for (let b = 0; b < 3; b++) {
      for (let i = 0; i < 26; i++) j.push(`D${b}.${AZ[i]}`);
      for (let i = 0; i < GROUPS * PER_GROUP; i++) j.push(`C${b}.${i}`);
    }
    for (let k = 0; k < 4; k++) j.push(`X${k}`);
    return j;
  }
  build() {
    const id = new Map(); const jacks = Bombe.jacks(); jacks.forEach((j, i) => id.set(j, i));
    const p = jacks.map((_, i) => i);
    const find = x => { while (p[x] !== x) x = p[x] = p[p[x]]; return x; };
    const join = (a, b) => { p[find(id.get(a))] = find(id.get(b)); };
    for (let b = 0; b < 3; b++) for (let g = 0; g < GROUPS; g++) for (let i = 1; i < PER_GROUP; i++) join(`C${b}.${g * PER_GROUP}`, `C${b}.${g * PER_GROUP + i}`);
    for (const c of this.cables) join(c.a, c.b);
    for (const s of this.bridges) join(`E${s}.O`, `E${s + 1}.I`);
    const nets = new Map();
    this.netOf = {};
    for (const j of jacks) { const r = find(id.get(j)); if (!nets.has(r)) nets.set(r, nets.size); this.netOf[j] = nets.get(r); }
    this.nNets = nets.size;
    this.live = new Uint8Array(this.nNets * 26);
    this.queue = new Int32Array(this.nNets * 26);
    this.scr = Array.from({ length: this.nNets }, () => []);
    this.dia = Array.from({ length: this.nNets }, () => []);
    for (let s = 0; s < 36; s++) {
      if (![0, 1, 2].every(r => this.drums[s * 3 + r].wheel)) continue;
      const a = this.netOf[`E${s}.I`], b = this.netOf[`E${s}.O`];
      this.scr[a].push([s, b]); if (a !== b) this.scr[b].push([s, a]);
    }
    for (let b = 0; b < 3; b++) for (let i = 0; i < 26; i++) this.dia[this.netOf[`D${b}.${AZ[i]}`]].push([b, i]);
    this.dnet = Int32Array.from({ length: 78 }, (_, k) => this.netOf[`D${(k / 26) | 0}.${AZ[k % 26]}`]);
    this.perm = Array.from({ length: 36 }, () => new Int8Array(26 * 26));
    this.dirty = false; this.permCycle = -1;
  }
  // steps each row has taken since the start, during sensing point t of machine cycle c
  static advance(c, t) { return [c * POINTS + t, c, (c / 26) | 0]; }
  cores(s, c, t) {
    const adv = Bombe.advance(c, t);
    return [0, 1, 2].map(r => { const d = this.drums[s * 3 + r]; return mod(d.set + WHEELS[d.wheel].off + adv[r]); });
  }
  perms(c) {
    if (this.permCycle === c) return;
    for (let s = 0; s < 36; s++) {
      if (![0, 1, 2].every(r => this.drums[s * 3 + r].wheel)) continue;
      const w = wheels([0, 1, 2].map(r => this.drums[s * 3 + r].wheel));
      const [, m, r] = this.cores(s, c, 0), P = this.perm[s];
      // right and middle wheels are fixed for the whole sensing sweep, so fold them together once
      const inn = new Int8Array(26), out = new Int8Array(26);
      for (let x = 0; x < 26; x++) {
        const y = mod(w[2].fwd[mod(x + r)] - r); const z = mod(w[1].fwd[mod(y + m)] - m);
        inn[x] = z; out[z] = x;
      }
      for (let t = 0; t < 26; t++) {
        const l = this.cores(s, c, t)[0];
        for (let x = 0; x < 26; x++) {
          const y = mod(w[0].fwd[mod(inn[x] + l)] - l);
          P[t * 26 + x] = out[mod(w[0].inv[mod(UKW_B[y] + l)] - l)];
        }
      }
    }
    this.permCycle = c;
  }
  // put the test voltage on for chain k and flood it through drums, cables and diagonal board
  trace(k, c, t) {
    if (this.dirty) this.build();
    this.perms(c);
    const { live, queue, scr, dia, dnet, perm } = this;
    live.fill(0); let n = 0;
    const home = this.netOf[`X${k}`];
    for (let i = 0; i < 26; i++) if (this.keys[k][i]) { live[home * 26 + i] = 1; queue[n++] = home * 26 + i; }
    for (let q = 0; q < n; q++) {
      const node = queue[q], net = (node / 26) | 0, w = node % 26;
      for (const [s, other] of scr[net]) {
        const v = other * 26 + perm[s][t * 26 + w];
        if (!live[v]) { live[v] = 1; queue[n++] = v; }
      }
      for (const [b, l] of dia[net]) {
        const v = dnet[b * 26 + w] * 26 + l;
        if (!live[v]) { live[v] = 1; queue[n++] = v; }
      }
    }
    return live.subarray(home * 26, home * 26 + 26);
  }
  armed(k) { return this.chain[k] && this.keys[k].some(Boolean); }
  // every chain that would let the relays drop at this point
  sense(c, t) {
    const hits = [];
    for (let k = 0; k < 4; k++) {
      if (!this.armed(k)) continue;
      const reg = this.trace(k, c, t);
      let lit = 0; for (let i = 0; i < 26; i++) lit += reg[i];
      if (lit < 26) hits.push({ chain: k, reg: Array.from(reg), letters: Bombe.read(reg) });
    }
    return hits;
  }
  // 25 live: the dead wire is the stecker. 1 live: that wire is. Otherwise every dead wire is possible.
  static read(reg) {
    const on = [], off = []; reg.forEach((v, i) => (v ? on : off).push(AZ[i]));
    return on.length === 1 ? on : off;
  }
  indicator(c, t) { return Bombe.advance(c, t).map(n => AZ[mod(25 - n)]); }
}

// ---------------------------------------------------------------- menu making
export function crashes(cipher, crib, at) { const out = []; for (let i = 0; i < crib.length; i++) if (cipher[at + i] === crib[i]) out.push(i); return out; }

function components(edges) {
  const comp = []; const seen = new Set();
  for (const e of edges) {
    if (seen.has(e)) continue;
    const letters = new Set([e.a, e.b]), es = new Set([e]); let grew = true;
    while (grew) { grew = false; for (const f of edges) if (!es.has(f) && (letters.has(f.a) || letters.has(f.b))) { es.add(f); letters.add(f.a); letters.add(f.b); grew = true; } }
    es.forEach(x => seen.add(x)); comp.push({ edges: [...es], letters: [...letters] });
  }
  return comp;
}
function rng(seed) { return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; }

export function makeMenu(cipher, crib, at = 0, max = 12) {
  const edges = [...crib].map((p, i) => ({ a: p, b: cipher[at + i], pos: i + 1 }));
  let best = components(edges).sort((x, y) => (y.edges.length - y.letters.length) * 3 + y.edges.length - (x.edges.length - x.letters.length) * 3 - x.edges.length)[0];
  let es = best.edges;
  const degree = (list, l) => list.reduce((n, e) => n + (e.a === l) + (e.b === l), 0);
  while (es.length > max) {
    // shed a dead-end letter first: loops are what kill false stops
    let drop = es.filter(e => degree(es, e.a) === 1 || degree(es, e.b) === 1).pop();
    if (!drop) drop = es.find(e => components(es.filter(x => x !== e)).length === 1) || es[es.length - 1];
    es = es.filter(e => e !== drop);
  }
  // order the links as long unbroken trails, so neighbouring scramblers can be bridged
  const rand = rng(7); let trail = null;
  for (let k = 0; k < 400; k++) {
    const left = [...es]; const out = []; let end = null, breaks = 0;
    while (left.length) {
      let opts = left.filter(e => end && (e.a === end || e.b === end));
      if (!opts.length) { breaks++; opts = left; end = null; }
      const e = opts[(rand() * opts.length) | 0]; left.splice(left.indexOf(e), 1);
      let from = end ?? (rand() < .5 ? e.a : e.b); const to = from === e.a ? e.b : e.a;
      out.push({ from, to, pos: e.pos }); end = to;
    }
    if (!trail || breaks < trail.breaks) trail = { out, breaks };
  }
  return finishMenu(trail.out);
}
export function finishMenu(links, want) {
  const letters = [...new Set(links.flatMap(l => [l.from, l.to]))];
  const deg = l => links.reduce((n, e) => n + (e.from === l) + (e.to === l), 0);
  const input = want || [...letters].sort((a, b) => deg(b) - deg(a))[0];
  return { links, letters, input, loops: links.length - letters.length + 1 };
}
export const demoMenu = () => finishMenu([
  ['U', 'E', 11], ['E', 'G', 5], ['G', 'R', 6], ['R', 'A', 14], ['A', 'S', 13], ['S', 'V', 7],
  ['V', 'E', 16], ['E', 'N', 2], ['H', 'Z', 10], ['Z', 'R', 9], ['R', 'G', 12], ['G', 'L', 15],
].map(([from, to, pos]) => ({ from, to, pos })), 'G');   // the documented demonstration takes its input at G

export const setting = pos => [25, 25, mod(pos - 1)];   // position 1 is ZZA, 2 is ZZB ...

// the cable list a Wren would work from, for one bank
export function plugging(menu, bank) {
  const base = bank * 12, cables = [], bridges = [], ends = {};
  menu.letters.forEach(l => (ends[l] = []));
  menu.links.forEach((k, i) => {
    const prev = menu.links[i - 1], next = menu.links[i + 1];
    if (!(prev && prev.to === k.from)) ends[k.from].push(`E${base + i}.I`);
    ends[k.to].push(`E${base + i}.O`);
    if (next && next.from === k.to) bridges.push(base + i);
  });
  let g = 0;
  const order = [...menu.letters].sort((a, b) => (b === menu.input) - (a === menu.input) || ends[b].length - ends[a].length);
  for (const l of order) {
    const jacks = [...ends[l]]; if (l === menu.input) jacks.push(`X${bank}`);
    const db = `D${bank}.${l}`;
    if (jacks.length === 1) { cables.push({ a: jacks[0], b: db, letter: l }); continue; }
    let slot = 0, group = g++;
    const next = () => { if (slot === PER_GROUP) throw new Error('commons full'); return `C${bank}.${group * PER_GROUP + slot++}`; };
    if (group >= GROUPS) throw new Error('out of commons');
    cables.push({ a: db, b: next(), letter: l });
    for (const j of jacks) cables.push({ a: j, b: next(), letter: l });
  }
  return { cables, bridges };
}
// What to plug on the whole machine for a menu and up to three wheel orders
export function jobPlan(menu, orders) {
  return orders.map((order, bank) => ({ order, bank, ...plugging(menu, bank), settings: menu.links.map(k => setting(k.pos)) }));
}

// ---------------------------------------------------------------- checking a stop
// the checking machine: wheel order, ring letters from the indicator, drums at the menu letters
export function checkLamp(order, ind, drumSet, x) {
  const w = wheels(order); const p = [0, 1, 2].map(r => mod(drumSet[r] + 25 - L(ind[r]) + w[r].off));
  return scramble(w, ...p, x);
}
export function checkStop(menu, order, ind, guess) {
  const st = { [menu.input]: guess }; const log = []; let ok = true;
  const claim = (l, v, via) => {
    if (st[l] === undefined) { st[l] = v; log.push({ l, v, via }); return true; }
    if (st[l] !== v) { log.push({ l, v, via, clash: st[l] }); ok = false; }
    return false;
  };
  let grew = true; const used = new Set();
  while (grew) {
    grew = false;
    menu.links.forEach((k, i) => {
      if (used.has(i)) return;
      const from = st[k.from] !== undefined ? k.from : st[k.to] !== undefined ? k.to : null; if (!from) return;
      const to = from === k.from ? k.to : k.from;
      used.add(i); grew = true;
      claim(to, AZ[checkLamp(order, ind, setting(k.pos), L(st[from]))], i + 1);
    });
  }
  // steckering is mutual: if A is plugged to B, nothing else can be plugged to either
  const pair = {}; const clash = [];
  for (const [a, b] of Object.entries(st)) for (const [x, y] of [[a, b], [b, a]]) {
    if (pair[x] !== undefined && pair[x] !== y) { ok = false; clash.push([x, pair[x], y]); } else pair[x] = y;
  }
  return { ok, steckers: st, pair, log, clash };
}

// The Enigma key that a good stop hands you. slip moves the unknown right-hand ring.
export function keyFrom(order, ind, slip = 0) {
  const w = wheels(order); const start = w.map(x => mod(24 + x.off)), rings = [...ind].map(L);
  start[2] = mod(start[2] + slip); rings[2] = mod(rings[2] + slip);
  return { order, rings: rings.map(i => AZ[i]).join(''), start: start.map(i => AZ[i]).join('') };
}
export const pairList = pair => Object.entries(pair).filter(([a, b]) => a < b).map(([a, b]) => a + b);

const SAMPLE = `WETTERVORHERSAGEFUERDIENACHTWOLKIGMITREGENUNDWINDAUSNORDWESTKEINEBESONDERENEREIGNISSEANDIEGRUPPEDASOBERKOMMANDODERWEHRMACHTGIBTBEKANNTDERFEINDSTEHTVORDERSTADTWIRBRAUCHENMUNITIONUNDTREIBSTOFFXXGEHEIMEKOMMANDOSACHEXUBOOTANGRIFFGELEITZUGQUADRATNULLUHRMORGENFRUEHDEUTSCHESOLDATENSINDINSTELLUNGGEGANGENXTHEWEATHERFORTHENIGHTISCLOUDYWITHRAINANDWINDFROMTHENORTHNOTHINGSPECIALTOREPORTMEETMEATTHEOLDBRIDGEATMIDNIGHTANDBRINGTHEMAPSWEWILLATTACKATDAWNTHISISATESTMESSAGEHELLOWORLDSOMETIMESITISTHEPEOPLENOONEIMAGINESANYTHINGOFWHODOTHETHINGSNOONECANIMAGINEXTHEQUICKBROWNFOXJUMPSOVERTHELAZYDOGYOUHAVECRACKEDTHECODECONGRATULATIONS`;
const BI = new Float32Array(676).fill(Math.log(.12));
{ const n = new Float32Array(676); for (let i = 1; i < SAMPLE.length; i++) n[L(SAMPLE[i - 1]) * 26 + L(SAMPLE[i])]++; for (let i = 0; i < 676; i++) BI[i] = Math.log(n[i] + .12); }
export const score = s => { let v = 0; for (let i = 1; i < s.length; i++) v += BI[L(s[i - 1]) * 26 + L(s[i])]; return v; };

// Finish the plugboard from the rest of the crib, then try the ring slips for the turnover.
export function finishKey({ cipher, crib, at }, order, ind, pair) {
  const known = { ...pair }; let bad = false;
  const base = keyFrom(order, ind); const w = wheels(order);
  const put = (a, b) => { if ((known[a] ?? b) !== b || (known[b] ?? a) !== a) { bad = true; return false; } if (known[a] === b) return false; known[a] = b; known[b] = a; return true; };
  let grew = true;
  while (grew && !bad) {
    grew = false;
    for (let i = 0; i < crib.length; i++) for (const [x, y] of [[crib[i], cipher[at + i]], [cipher[at + i], crib[i]]]) if (known[x] !== undefined) {
      const p = setting(i + 1).map((v, r) => mod(v + 25 - L(ind[r]) + w[r].off));
      if (put(y, AZ[scramble(w, ...p, L(known[x]))])) grew = true;
    }
  }
  const run = (plugs, slip) => new Enigma({ ...keyFrom(order, ind, slip), plugs }).text(cipher.slice(at));
  let plugs = pairList(known), best = null;
  for (let slip = 0; slip < 26; slip++) {
    const text = run(plugs, slip); let hit = 0; for (let i = 0; i < crib.length; i++) hit += text[i] === crib[i];
    const v = score(text) + hit * 8; if (!best || v > best.v + 1e-6) best = { v, slip, text, hit };
  }
  const free = [...AZ].filter(c => known[c] === undefined);
  for (let more = true; more && plugs.length < 10;) {
    more = false; let top = best;
    for (const a of free) for (const b of free) if (a < b && !plugs.some(p => p.includes(a) || p.includes(b))) {
      const text = run([...plugs, a + b], best.slip); let hit = 0; for (let i = 0; i < crib.length; i++) hit += text[i] === crib[i];
      const v = score(text) + hit * 8; if (v > top.v + .5) top = { v, slip: best.slip, text, hit, add: a + b };
    }
    if (top.add) { plugs = [...plugs, top.add]; best = { ...top, add: undefined }; more = true; }
  }
  return { bad, plugs, slip: best.slip, text: best.text, base };
}

// ---------------------------------------------------------------- a German operator with a secret daily key
export function secretMessage(plain, cribLen, { wheelSet = ['I', 'II', 'III', 'IV', 'V'], random = Math.random } = {}) {
  const pick = (a, n) => { const p = [...a], o = []; while (o.length < n) o.push(p.splice((random() * p.length) | 0, 1)[0]); return o; };
  for (let tries = 0; tries < 5000; tries++) {
    const order = pick(wheelSet, 3), rings = pick([...AZ, ...AZ], 3).join(''), start = pick([...AZ, ...AZ], 3).join('');
    const l = pick([...AZ], 20), plugs = []; for (let i = 0; i < 20; i += 2) plugs.push(l[i] + l[i + 1]);
    const e = new Enigma({ order, rings, start, plugs }); const left = e.pos[0]; let cipher = '', bad = false;
    for (let i = 0; i < plain.length; i++) { cipher += AZ[e.key(L(plain[i]))]; if (e.turned && i < cribLen) { bad = true; break; } if (e.pos[0] !== left) { bad = true; break; } }
    if (bad) continue;
    const crib = plain.slice(0, cribLen), menu = makeMenu(cipher, crib);
    if (menu.links.length < 10 || menu.loops < 2 || menu.letters.length + menu.loops * 1.8 < 12.4) continue;
    try { plugging(menu, 0); } catch { continue; }
    // only pass on traffic that a cryptanalyst could finish from this crib alone
    const ind = [0, 1, 2].map(r => AZ[mod(50 + WHEELS[order[r]].off - (L(start[r]) - L(rings[r])) )]);
    const pb = plugboard(plugs), steck = {}; menu.letters.forEach(c => { steck[c] = AZ[pb[L(c)]]; steck[AZ[pb[L(c)]]] = c; });
    if (finishKey({ cipher, crib, at: 0 }, order, ind, steck).text !== plain) continue;
    return { cipher, crib, at: 0, menu, plain, ind: ind.join(''), secret: { order, rings, start, plugs } };
  }
  return null;
}
export function candidateOrders(truth, set = ['I', 'II', 'III', 'IV', 'V'], random = Math.random) {
  const all = []; for (const a of set) for (const b of set) for (const c of set) if (a !== b && b !== c && a !== c && [a, b, c].join() !== truth.join()) all.push([a, b, c]);
  const out = [all.splice((random() * all.length) | 0, 1)[0], all.splice((random() * all.length) | 0, 1)[0]];
  out.splice((random() * 3) | 0, 0, truth); return out;
}
