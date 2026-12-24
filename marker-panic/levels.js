'use strict';
// ---------- levels ----------
// Everything is in board pixels from the start of the level. floors: [x0, x1, y] black lines that stay. blocks: [x0, x1, top, bottom] he cannot run through.
// grease: [x0, x1, top, bottom] where ink does not stick. at: [x, what] comes when he gets that far. mix: what else comes, every so many seconds.
// stars: three to pick up; in a boss level every life he has left is a star.
const LV = [
  { name: 'First steps', len: 3400, floors: [[-80, 700, 470], [1060, 1500, 470], [1900, 2250, 420], [2900, 3900, 500]], stars: [[880, 330], [1700, 300], [2570, 250]],
    notes: [[560, 220, 'Hold the mouse button', 'blue'], [574, 258, 'and draw him a floor!', 'blue'], [1120, 300, 'Lines fade, so keep moving.', 'blue'], [1930, 560, 'Pick up the stars!', 'red'], [2960, 380, 'Run through the flag.', 'teal']] },
  { name: 'Stretch', len: 4100, floors: [[-80, 1100, 480], [1300, 2300, 480], [2450, 2800, 480], [3480, 4600, 440]], blocks: [[760, 840, 325, 720], [1500, 2050, -20, 430]], stars: [[800, 235], [1780, 455], [2620, 255]],
    notes: [[430, 210, 'Too high to jump. Draw a ramp!', 'blue'], [1190, 300, 'Hold S: pancake!', 'blue'], [2440, 150, 'Hold W: long legs!', 'blue'], [2840, 560, 'Right-click the next line', 'blue'], [2850, 598, 'and he flies over to it.', 'blue']] },
  { name: 'Incoming!', len: 4700, floors: [[-80, 900, 470], [1250, 1900, 470], [2300, 3000, 430], [3500, 3900, 480], [4300, 5200, 470]], stars: [[1080, 300], [2100, 540], [3300, 260]], at: [[620, 'missile slow'], [1300, 'missile'], [1650, 'spiky'], [2350, 'spiky'], [2700, 'missile top']], mix: [2800, 4.2, 'missile', 'spiky'],
    notes: [[620, 190, 'Missile! Draw a wall', 'red'], [630, 228, 'to bounce it away.', 'red'], [1300, 620, 'F shoots. Balls bounce off your lines.', 'blue']] },
  { name: 'Ring the bell', len: 3900, floors: [[-80, 860, 500], [1800, 2420, 500], [3450, 4500, 480]], stars: [[1600, 250], [1980, 350], [3200, 300]], at: [[620, 'bell 0'], [2200, 'bell 1']] },
  { name: 'The horned guy', boss: 'grump', floors: [[-80, 1000, 470]], notes: [[430, 200, 'He throws spiky balls.', 'red'], [440, 238, 'Draw a wall and send them back!', 'red']] },
  { name: 'Here, kitty', len: 5000, cat: 1450, floors: [[-80, 900, 480], [2300, 2600, 420], [3400, 3700, 480], [4600, 5500, 470]], stars: [[1900, 260], [3000, 300], [4200, 240]], at: [[2050, 'spiky'], [2900, 'crab']], mix: [2900, 3.4, 'spiky', 'crab'],
    notes: [[620, 200, 'A cat waits ahead. Hop on!', 'blue']] },
  { name: 'Greasy spots', len: 4200, floors: [[-80, 700, 480], [1180, 1500, 460], [2050, 2300, 420], [2850, 3200, 480], [3700, 4700, 460]], grease: [[760, 1120, 0, 720], [1560, 1990, 0, 720], [2360, 2790, 210, 720], [3260, 3640, 0, 720]], stars: [[940, 425], [2575, 120], [3450, 425]], at: [[1250, 'missile'], [2100, 'missile'], [2900, 'missile top']],
    notes: [[330, 200, 'Grease! Ink does not stick to it.', 'red'], [340, 238, 'Right-click the next line to fly over.', 'blue']] },
  { name: 'Shark bay', len: 4400, floors: [[-80, 600, 440], [1500, 1700, 440], [2700, 2900, 420], [3900, 4900, 460]], stars: [[1100, 560], [2250, 240], [3400, 560]], at: [[800, 'shark'], [2050, 'shark'], [3150, 'shark']], mix: [1500, 6.5, 'missile'] },
  { name: 'Playing with fire', len: 4700, floors: [[-80, 900, 470], [1500, 2350, 470], [3200, 3700, 440], [4300, 5200, 470]], blocks: [[2000, 2080, 325, 720]], stars: [[1250, 250], [2040, 220], [4000, 300]], at: [[750, 'mage'], [2900, 'mage']], mix: [2300, 6, 'spiky'] },
  { name: 'The goggle boss', boss: 'fuzz', floors: [[-80, 1000, 470]] },
  { name: 'Gone fishing', len: 5200, floors: [[-80, 1000, 470], [1500, 1850, 460], [2450, 3000, 470], [3650, 4000, 440], [4700, 5800, 470]], stars: [[1230, 320], [2150, 260], [4350, 300]], suns: [[3300, 260]], at: [[560, 'frog'], [1560, 'frog'], [2600, 'fisher']], mix: [3700, 5, 'missile', 'spiky'] },
  { name: 'Surf is up', len: 5300, floors: [[-80, 1000, 470], [1650, 2200, 480], [2900, 3250, 450], [3900, 4300, 470], [4800, 5900, 470]], stars: [[1300, 300], [2550, 260], [4550, 320]], suns: [[3550, 250]], at: [[520, 'surfer'], [1750, 'bug'], [2950, 'surfer'], [4000, 'frog']] },
  { name: 'Look up!', len: 5400, floors: [[-80, 900, 470], [1450, 1800, 450], [2400, 2900, 480], [3500, 3800, 450], [4800, 6000, 470]], stars: [[1180, 320], [2100, 250], [4200, 280]], suns: [[3150, 280]], at: [[560, 'pencil'], [1950, 'spy'], [3600, 'pencil']], notes: [[430, 200, 'Something sharp is up there.', 'red'], [440, 238, 'Draw a roof over your head!', 'blue']] },
  { name: 'Quiet, please', len: 5400, pal: 2700, floors: [[-80, 1100, 470], [1700, 2050, 460], [3300, 3650, 450], [4800, 6000, 470]], stars: [[1400, 300], [2300, 260], [4200, 300]], suns: [[3000, 260]], at: [[600, 'angel'], [3000, 'dummy']], notes: [[400, 200, 'He cannot see you. He hears you!', 'red'], [410, 238, 'Draw far away and he strikes there.', 'blue']] },
  { name: 'The stone man', boss: 'stone', floors: [[-80, 1000, 470]], notes: [[430, 200, 'Walls send his boulders back.', 'red']] },
  { name: 'Mushroom hop', len: 5400, floors: [[-80, 1100, 470], [1900, 2500, 500], [3150, 3800, 470], [4700, 6000, 470]], stars: [[1500, 170], [2820, 200], [4250, 250]], suns: [[2100, 300]], at: [[520, 'mush'], [1950, 'elf'], [3200, 'mush']], notes: [[430, 200, 'Bounce on their caps!', 'blue']] },
  { name: 'Night shift', len: 5400, floors: [[-80, 1100, 470], [1700, 2100, 460], [3000, 3400, 450], [4700, 6000, 470]], stars: [[1400, 300], [2550, 250], [4050, 300]], suns: [[2850, 250]], at: [[540, 'bat'], [1750, 'ghost'], [3600, 'bat']] },
  { name: 'Hot and cold', len: 5600, pal: 3300, floors: [[-80, 1300, 470], [1900, 2700, 470], [3300, 4000, 470], [4900, 6200, 470]], stars: [[1600, 300], [3000, 280], [4450, 300]], suns: [[2900, 260]], at: [[560, 'ice'], [2000, 'santa'], [3500, 'ice']] },
  { name: 'Bird day', len: 6200, lift: 1500, floors: [[-80, 1100, 470], [3500, 4300, 470], [5300, 6800, 470]], stars: [[1900, 250], [2700, 420], [4800, 300]], at: [[520, 'box'], [3500, 'knife']], notes: [[1290, 640, 'Ride in the basket of the triangle bird.', 'blue'], [1300, 676, 'W up, S down, Space lets go.', 'blue']] },
  { name: 'Lava lake', boss: 'lord', floors: [[-80, 1000, 470]], notes: [[430, 200, 'Fall? Land on the boat!', 'blue']] },
  { name: 'Catch me!', len: 5400, floors: [[-80, 1700, 480], [2300, 3500, 480], [4400, 6000, 470]], stars: [[1950, 280], [3000, 200], [3950, 300]], suns: [[2700, 260]], at: [[480, 'boom'], [2400, 'hollow']], notes: [[430, 180, 'Draw a closed shape around him!', 'blue'], [440, 218, 'Shots only tickle him.', 'red']] },
  { name: 'Kitchen trouble', len: 5600, give: 2500, floors: [[-80, 1500, 480], [2000, 2700, 470], [3300, 4200, 480], [4900, 6200, 470]], stars: [[1750, 300], [3000, 260], [4550, 300]], at: [[520, 'cook'], [2050, 'sharp'], [3400, 'nose']], notes: [[3330, 200, 'Bless you!', 'teal'], [430, 200, 'That nose gets very long.', 'red'], [440, 238, 'Put a wall in front of it!', 'blue']] },
  { name: 'Stare contest', len: 5600, floors: [[-80, 1300, 470], [1800, 3000, 480], [3700, 4200, 460], [4900, 6200, 470]], stars: [[1550, 290], [3350, 260], [4550, 300]], suns: [[2900, 260]], at: [[520, 'cap'], [1900, 'liz'], [3750, 'cap']], notes: [[430, 200, 'If he stares at you, left is right.', 'red'], [440, 238, 'Draw something in between!', 'blue']] },
  { name: 'Meteor day', len: 6000, pal: 3000, floors: [[-80, 1300, 470], [1900, 3300, 470], [3800, 4300, 450], [5100, 6600, 470]], stars: [[1600, 280], [3550, 260], [4700, 300]], suns: [[2600, 260]], at: [[520, 'eyeg'], [2100, 'neck']] },
  { name: 'Big mouth', boss: 'maw', floors: [[-80, 1000, 470]], notes: [[430, 200, 'His hands come from above.', 'red'], [440, 238, 'Draw a roof!', 'blue']] },
  { name: 'Two circles', portals: true, free: true, len: 3500, floors: [[-80, 1000, 480], [1130, 2100, 480], [2230, 2750, 480], [2950, 4300, 480]], blocks: [[1000, 1130, -20, 720], [1450, 1480, 110, 300], [1680, 1710, 110, 300], [1450, 1710, 80, 110], [1450, 1710, 300, 330], [2100, 2230, -20, 720]], stars: [[700, 330], [1580, 210], [2500, 300]],
    notes: [[420, 190, 'Three markers! Press 2', 'purple'], [430, 228, 'and draw a purple circle near him.', 'purple'], [420, 280, 'The orange one (3) goes behind the wall.', 'orange'], [430, 318, 'Then jump in!', 'teal'], [1250, 590, 'That star is locked in. Is it?', 'red']] },
  { name: 'Wrong way!', portals: true, len: 4600, floors: [[-80, 900, 480], [1345, 2050, 300], [2540, 3250, 480], [3380, 3800, 480], [4000, 5400, 480]], grease: [[930, 1330, 0, 720], [2080, 2480, 0, 720]], blocks: [[3250, 3380, -20, 720]], stars: [[1160, 250], [1750, 130], [3600, 200]], at: [[500, 'missile'], [1500, 'missile'], [2800, 'missile'], [3400, 'missile top']],
    notes: [[430, 190, 'Missiles fly through circles too', 'purple'], [440, 228, 'and come out on your side.', 'orange'], [1430, 480, 'Q or the wheel: next marker', 'teal']] },
  { name: 'Locked rooms', portals: true, len: 4300, floors: [[-80, 900, 480], [980, 1480, 300], [1560, 2060, 560], [2140, 2640, 330], [2720, 3220, 540], [3300, 5100, 480]], blocks: [[900, 980, -20, 720], [1480, 1560, -20, 720], [2060, 2140, -20, 720], [2640, 2720, -20, 720], [3220, 3300, -20, 720]], stars: [[1230, 140], [1810, 250], [2970, 200]], at: [[1000, 'spiky'], [2150, 'spiky'], [2750, 'spiky']],
    notes: [[380, 200, 'Five walls. No doors.', 'red'], [390, 238, 'Two circles will do.', 'purple']] },
  { name: 'Shoot through it', portals: true, len: 3900, floors: [[-80, 860, 500], [1800, 2420, 500], [3450, 4700, 480]], stars: [[1600, 250], [1980, 350], [3200, 300]], at: [[620, 'bell 10'], [2200, 'bell 11']] },
  { name: 'Portal panic', portals: true, len: 5200, eraser: 95, floors: [[-80, 1000, 480], [1090, 1700, 440], [2140, 2700, 330], [2790, 3500, 520], [3590, 4000, 380], [4500, 6000, 480]], grease: [[1720, 2110, 0, 720]], blocks: [[1000, 1090, -20, 720], [2700, 2790, -20, 720], [3500, 3590, -20, 720]], stars: [[1400, 200], [3150, 240], [4250, 260]], at: [[1200, 'missile'], [2900, 'missile'], [4300, 'missile top']],
    notes: [[380, 200, 'The eraser again. Think fast!', 'red']] },
  { name: 'Remember this', free: true, len: 5200, floors: [[-80, 1900, 480], [2050, 3700, 480], [4000, 6400, 480]], stars: [[420, 330], [1960, 300], [3850, 280]], at: [[560, 'memo 0'], [2200, 'memo 1'], [3300, 'frog'], [4200, 'memo 2']] },
  { name: 'The Scribbler', boss: 'scrib', floors: [[-80, 1000, 470]], notes: [[430, 200, 'He steals the lines you draw.', 'red'], [440, 238, 'Send them back with a wall!', 'blue']] },
  { name: 'Little fires', len: 4600, water: 420, floors: [[-80, 1000, 470], [1500, 2300, 470], [2800, 3300, 450], [3900, 5400, 470]], stars: [[1250, 280], [2550, 260], [3600, 280]], suns: [[3100, 250]], at: [[600, 'spark'], [900, 'spark'], [1600, 'spark'], [1900, 'spark'], [2400, 'mage'], [3000, 'spark'], [3700, 'spark'], [4000, 'spark']], notes: [[300, 180, 'The water guy hates fire.', 'blue'], [310, 218, 'F squirts.', 'blue']] },
  { name: 'Fire Boss', boss: 'blaze', floors: [[-80, 1000, 470]], notes: [[430, 200, 'Bullets do nothing.', 'red'], [440, 238, 'Get the water guy!', 'blue']] },
  { name: 'Sepin King', boss: 'sepk', floors: [[-80, 1000, 470]], notes: [[430, 200, 'His minions bounce off your walls.', 'red']] },
  { name: 'Encore!', free: true, len: 5200, axe: 560, floors: [[-80, 1100, 470], [1500, 2500, 480], [2950, 3900, 460], [4300, 5700, 470]], stars: [[1300, 260], [2720, 280], [4100, 250]], at: [[800, 'missile'], [900, 'missile'], [1500, 'crab'], [1650, 'frog'], [2300, 'missile'], [2350, 'missile top'], [2900, 'bug'], [3500, 'knife'], [4300, 'elf']], mix: [1200, 3.2, 'missile', 'spiky', 'crab'],
    notes: [[330, 200, 'Grab the red guitar!', 'red'], [340, 238, 'F strums. The sound throws everything back.', 'red']] },
  { name: 'Basket ride', len: 7000, lift: 900, floors: [[-80, 1100, 470], [3300, 4200, 480], [5900, 7600, 470]], stars: [[1900, 210], [2650, 470], [5000, 260]], at: [[1500, 'missile'], [2100, 'missile'], [2600, 'bat'], [3400, 'mush'], [3900, 'vinc']],
    notes: [[560, 640, 'Hop in the basket.', 'blue'], [570, 676, 'W up, S down, Space lets go.', 'blue']] },
  { name: 'Big hug', len: 5200, floors: [[-80, 1300, 470], [1700, 2600, 480], [3000, 3700, 450], [4100, 5700, 470]], stars: [[1500, 270], [2800, 260], [3900, 250]], at: [[520, 'grin'], [2000, 'spiky'], [2200, 'grin'], [3300, 'missile'], [3700, 'grin']], notes: [[330, 200, 'He claps his hands together.', 'red'], [340, 238, 'Run out, or draw walls beside you!', 'red']] },
  { name: 'Vincent', len: 6200, floors: [[-80, 1100, 470], [1500, 2100, 460], [2500, 4300, 470], [4800, 6700, 470]], stars: [[1300, 260], [2300, 540], [4550, 250]], at: [[620, 'missile'], [1200, 'crab'], [1700, 'spiky'], [2700, 'vinc'], [4600, 'missile'], [5000, 'frog']], notes: [[2420, 180, 'VINCENT is waiting ahead.', 'blue']] },
  { name: 'Air', boss: 'air', floors: [[-80, 1000, 470]], notes: [[430, 200, 'He pushes you off the edge.', 'red'], [440, 238, 'Water and fire hurt him.', 'blue']] },
  { name: 'Stampede', pal: 2300, len: 5700, floors: [[-80, 1800, 480], [2200, 4000, 480], [4400, 6200, 470]], stars: [[1200, 250], [2000, 560], [4200, 280]], at: [[700, 'horse'], [2000, 'dino'], [3000, 'beast'], [4300, 'ramp']], mix: [3500, 6, 'crab'] },
  { name: 'The big eraser', len: 6700, eraser: 200, floors: [[-80, 700, 470], [1300, 1720, 470], [2350, 3100, 480], [3500, 4300, 470], [5000, 5300, 420], [6100, 7200, 470]], blocks: [[1500, 1580, 330, 720], [2500, 2900, -20, 430], [4000, 4080, 325, 720]], stars: [[1000, 330], [3300, 300], [5650, 250]], at: [[1900, 'missile'], [2550, 'eraser'], [3250, 'missile'], [4650, 'missile top']],
    notes: [[330, 200, 'The eraser is coming. Run!', 'red']] },
  { name: 'Long arms', len: 5000, floors: [[-80, 700, 470], [1400, 1700, 450], [2700, 3180, 500], [4250, 5400, 480]], stars: [[1100, 300], [2200, 250], [4080, 320]], at: [[700, 'tall'], [1800, 'grin'], [2960, 'bell 2']] },
  { name: 'Three heads', boss: 'hydra', floors: [[-80, 1000, 470]], notes: [[430, 200, 'Bounce his darts back, or shoot him.', 'red']] },
  { name: 'The final boss', boss: 'final', floors: [[-80, 1000, 470]] },
];
const ROWS = ['First class', 'Extra credit', 'Recess', 'Field trip', 'After school', 'More markers', 'Homework', 'Windy day', 'Final exam'];
let done = {}; try { done = JSON.parse(localStorage.getItem('mp-levels')) || {}; if (!localStorage.getItem('mp-levels-20')) { const d = {}; for (const i in done) d[i < 10 ? i : +i + 5] = done[i]; done = d; localStorage.setItem('mp-levels', JSON.stringify(done)); localStorage.setItem('mp-levels-20', 1); } if (!localStorage.getItem('mp-levels-25')) { const d = {}; for (const i in done) d[i < 15 ? i : +i + 5] = done[i]; done = d; localStorage.setItem('mp-levels', JSON.stringify(done)); localStorage.setItem('mp-levels-25', 1); } if (!localStorage.getItem('mp-levels-30')) { const d = {}; for (const i in done) d[i < 20 ? i : +i + 10] = done[i]; done = d; localStorage.setItem('mp-levels', JSON.stringify(done)); localStorage.setItem('mp-levels-30', 1); } if (!localStorage.getItem('mp-levels-40')) { const d = {}; for (const i in done) d[i < 30 ? i : +i + 5] = done[i]; done = d; localStorage.setItem('mp-levels', JSON.stringify(done)); localStorage.setItem('mp-levels-40', 1); } if (!localStorage.getItem('mp-levels-45')) { const d = {}; for (const i in done) d[i < 35 ? i : +i + 5] = done[i]; done = d; localStorage.setItem('mp-levels', JSON.stringify(done)); localStorage.setItem('mp-levels-45', 1); } } catch {} // the third and fourth rows came later
const bits = n => (n & 1) + (n >> 1 & 1) + (n >> 2 & 1), open = i => !i || LV[i].free || done[i - 1] !== undefined || done[i] !== undefined, LAST = LV.length - 1, hard = () => S.level ? S.level.i / LV.length : clamp(S.maxX / 16000, 0, 1);
function startLevel(i) {
  Sound.init(); newGame(); const L = LV[i]; S.level = { L, i, at: 0, got: 0, end: 0, lost: 0 }; S.nextCat = L.cat || 1e9; S.nextPal = L.pal || 1e9; S.nextLift = L.lift || 1e9; S.nextGive = L.give || 1e9; S.nextAxe = L.axe || 1e9; S.suns = (L.suns || []).map(q => ({ x: q[0], y: q[1], t: 0 })); S.nextDrops = 760; S.threat = 2; S.banner = 2.6; S.strokes = []; S.crabbed = true; S.script = 9;
  for (const f of L.floors) S.strokes.push(Object.assign(ledge(...f), { fixed: true }));
  for (const [x0, x1, y0, y1] of L.blocks || []) for (const q of [[x0, y0, x1, y0], [x0, y0, x0, y1], [x1, y0, x1, y1], [x0, y1, x1, y1]]) if (q[1] !== q[3] || (q[1] > 0 && q[1] < H)) S.strokes.push(Object.assign(solid(...q), { fixed: true, block: true }));
  if (L.eraser) S.eraser = { x: -520, v: L.eraser, hit: 0 };
  Sound.pause(false); show('play'); if (document.activeElement) document.activeElement.blur();
}
function levelStep(dt) {
  const V = S.level, L = V.L, p = S.p; S.noteT -= dt; if (V.end) { if ((V.end -= dt) <= 0) clearLevel(); return; }
  for (const w of S.warns) if ((w.t -= dt) <= 0) launch(w); S.warns = S.warns.filter(w => w.t > 0);
  const beastly = S.foes.some(f => (f.beast || f.kind === 'grump') && !f.out);
  if (L.boss) {
    if (S.maxX > 500 && !V.met) { V.met = true; S.banner = 0; if (L.boss === 'fuzz') return bigStart(); if (L.boss === 'final') return finalStart(); }
    if (V.met && !beastly) { if (V.foe && V.foe.out) { S.p.safe = 9; V.end = 1.8; S.foes = S.foes.filter(f => f.out); return; } if ((V.lost -= dt) <= 0) { V.lost = 1.5; if (L.boss === 'grump') spawnGrump(); else spawnBeast(L.boss); V.foe = S.foes.at(-1); if (L.boss === 'grump') V.foe.hp = 16; else V.foe.soft = { lord: 0.6, maw: 0.5, scrib: 0.6, blaze: 0.6, sepk: 0.6, air: 0.6 }[L.boss] || 0.36; } }
    if (V.foe && !V.foe.out) { if (V.foe.throws > 5) V.foe.throws = 0; if (V.foe.n > 8) V.foe.n = 0; } // here they do not run off
    return moreDrops();
  }
  const next = (L.at || [])[V.at];
  if (next && S.maxX > next[0]) { const [k, o] = next[1].split(' '); if (k === 'memo') { if (p.ground && !beastly) { V.at++; return memoStart(+o); } } else if (k === 'bell') { if (p.ground && !beastly) { V.at++; return roomStart(+o); } } else if (!BEASTS[k]) { V.at++; warn(k, k === 'missile' ? (o === 'top' ? 'top' : 'right') : 'top', o === 'slow'); } else if (!beastly) { V.at++; spawnBeast(k); } }
  if (L.mix && S.maxX > L.mix[0] && p.x < L.len - 500 && (S.threat -= dt) < 0) { S.threat = L.mix[1] * rnd(0.8, 1.2); const k = L.mix[2 + (Math.random() * (L.mix.length - 2) | 0)]; warn(k, k === 'missile' ? 'right' : 'top'); }
  if (S.nextDrops < L.len - 200) moreDrops();
  if (p.x > L.len && p.y < H - 20) { V.end = 1.1; p.safe = 9; S.foes.forEach(f => { if (!f.mine) f.life = Math.min(f.life, 0.1); }); S.warns = []; S.eraser = null; Sound.fx.win(); S.pows.push({ x: p.x, y: bodyY(p) - 100, t: 0, text: 'Made it!', c: TEAL }); }
}
// Parts of the board that only levels have: stars, blocks, the eraser.
function levelWorld(dt) {
  const V = S.level, L = V.L, p = S.p; if (!S.big) S.banner -= dt; (L.stars || []).forEach((q, i) => { if (!(V.got >> i & 1) && Math.hypot(q[0] - p.x, q[1] - bodyY(p)) < 62) { V.got |= 1 << i; Sound.fx.star(); S.pows.push({ x: q[0], y: q[1] - 40, t: 0, text: 'Star!', c: RED }); dust(q[0], q[1], 12, '#e0a800', 260); } });
  blockStep(L.blocks || []); const e = S.eraser; if (!e) return;
  e.hit -= dt; if (S.t > 2) e.x += e.v * (e.hit > 0 ? 0 : 1) * dt; e.x = Math.max(e.x, p.x - 1000); for (const s of S.strokes) if (!s.block) for (const q of s.pts) if (q.on && q.x < e.x) { q.on = false; if (Math.random() < 0.3) dust(q.x, q.y, 1, s.color, 120); }
  if (p.x < e.x + 34) { if (p.safe <= 0) hurt(false, 1); e.x = p.x - 420; e.hit = 1.2; if (mode === 'play' && !p.ground) { p.vx = 260; S.strokes.push(ledge(p.x - 60, p.x + 330, clamp(p.y + 60, 300, 520), 5)); } }
}
function blockStep(B) {
  const p = S.p; p.low = false;
  for (const [x0, x1, y0, y1] of B) {
    if (p.x + 26 <= x0 || p.x - 26 >= x1) continue; if (y1 < p.y - 18 && y1 > p.y - 88 && p.flat > 0.5) p.low = true;
    const top = bodyY(p) - 35 * (1 - 0.56 * p.flat); if (p.y <= y0 + 8 || top >= y1) continue;
    const l = p.x + 26 - x0, r = x1 - p.x + 26, u = y1 - top; if (!p.ground && p.vy <= 0 && u < 40 && u < Math.min(l, r)) { p.y += u; p.vy = 40; continue; }
    if (l < r) { p.x = x0 - 26; p.vx = Math.min(0, p.vx); } else { p.x = x1 + 26; p.vx = Math.max(0, p.vx); }
  }
}
const greasy = (x, y) => !!S.level && (S.level.L.grease || []).some(q => x > q[0] && x < q[1] && y > q[2] && y < q[3]);
function clearLevel() {
  const V = S.level, i = V.i, got = V.L.boss ? (1 << S.lives) - 1 : V.got; if (i === LAST && !crowned) crowned = true; done[i] = (done[i] || 0) | got; try { localStorage.setItem('mp-levels', JSON.stringify(done)); } catch {}
  $('ch').textContent = i === LAST ? 'You beat every level!' : `Level ${i + 1} done!`; $('cs').innerHTML = starRow(got); $('cn').textContent = V.L.boss ? 'One star for each life he had left.' : bits(got) === 3 ? 'All three stars!' : `Stars found: ${bits(got)} of 3.`; $('next').style.display = i < LAST ? '' : 'none'; if (i < LAST) $('next').textContent = `Next: ${LV[i + 1].name}`; show('clear'); Sound.pen(0); if (V.L.boss) Sound.fx.win();
}
const STAR = 'M12 1.8l3 6.6 7.1.7-5.4 4.8 1.6 7L12 17.2l-6.3 3.7 1.6-7L1.9 9.1l7.1-.7z', starRow = n => [0, 1, 2].map(i => `<svg viewBox="0 0 24 24" class="${n >> i & 1 ? 'got' : ''}"><path d="${STAR}"/></svg>`).join('');
function openMap() {
  newGame(); const now = LV.findIndex((_, i) => done[i] === undefined && open(i)); $('rows').innerHTML = ROWS.map((r, k) => `<section><h3>${r}</h3><div class="lv">` + LV.slice(k * 5, k * 5 + 5).map((L, j) => { const i = k * 5 + j; return `<button data-l="${i}" ${open(i) ? '' : 'disabled'} class="${i === now ? 'now ' : ''}${L.boss ? 'boss' : ''}"><b>${i + 1}</b><span>${L.name}</span><i>${starRow(done[i] || 0)}</i></button>`; }).join('') + '</div></section>').join('');
  $('rows').querySelectorAll('button').forEach(b => b.onclick = () => startLevel(+b.dataset.l)); $('total').textContent = `${Object.values(done).reduce((a, n) => a + bits(n), 0)} of ${LV.length * 3} stars`; show('map');
}
// ---------- drawing ----------
function starShape(r) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.48 : r; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); }
function drawLevelBack() {
  const L = S.level.L; for (const [x0, x1, y0, y1] of L.grease || []) { g.save(); const n = Math.ceil((x1 - x0) / 46), m = Math.ceil((y1 - y0) / 46), P = []; for (let i = 0; i <= n; i++) P.push([lerp(x0, x1, i / n), y0 + 10 + hash(i, x0) * 9]); for (let i = 1; i <= m; i++) P.push([x1 + hash(i, x1) * 9, lerp(y0, y1, i / m)]); for (let i = n; i >= 0; i--) P.push([lerp(x0, x1, i / n), y1 + hash(i, x0 + 3) * 9]); for (let i = m; i > 0; i--) P.push([x0 + hash(i, x0 + 7) * 9, lerp(y0, y1, i / m)]);
    path(P, true); g.fillStyle = 'rgba(224,176,64,.2)'; g.fill(); g.setLineDash([14, 12]); g.strokeStyle = 'rgba(176,122,20,.6)'; g.lineWidth = 3; g.stroke(); g.setLineDash([]); for (let i = 0; i < 7; i++) { const x = lerp(x0 + 40, x1 - 40, (hash(i, x0) + 1) / 2), y = lerp(Math.max(y0, 60) + 40, y1 - 60, (hash(i, x1) + 1) / 2); g.beginPath(); g.ellipse(x, y, 20 + i * 4, 9 + i * 1.5, -0.4, 0, 7); g.fillStyle = 'rgba(255,255,255,.5)'; g.fill(); } g.restore(); }
  for (const [x0, x1, y0, y1] of L.blocks || []) { g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.fillStyle = '#eef1f2'; g.fill(); g.clip(); for (let x = x0 - (y1 - y0); x < x1; x += 34) ink([[x, y1], [x + (y1 - y0), y0]], 2.6, 'rgba(35,40,43,.42)', false, x, 0.3); g.restore(); }
  for (const n of L.notes || []) text(n[2], n[0], n[1], 34, { red: RED, blue: BLUE, teal: TEAL, purple: '#8d46a0', orange: '#d9660a' }[n[3]], 0.01 * (n[0] % 5 - 2)); if (S.cat && S.cat.state === 'wait') text('Hop on!', S.cat.x, S.cat.y - 165, 32, BLUE, -0.02, 'center');
  (L.stars || []).forEach((q, i) => { if (S.level.got >> i & 1) return; g.save(); g.translate(q[0], q[1] + Math.sin(clock * 2.6 + i) * 5); g.rotate(Math.sin(clock * 1.9 + i) * 0.14); starShape(25); g.fillStyle = '#ffd84d'; g.fill(); g.strokeStyle = INK; g.lineWidth = 3.6; g.stroke(); g.restore(); });
  if (L.len) { const x = L.len, f = L.floors.at(-1)[2]; ink([[x, f - 4], [x + 2, f - 150], [x, f - 290]], 6, INK, false, 300, 0.4); for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) { const w = k => Math.sin(clock * 4 - k * 0.7) * (k * 1.6), X = x + 3 + c * 21, Y = f - 288 + r * 21; g.beginPath(); g.moveTo(X, Y + w(c)); g.lineTo(X + 21, Y + w(c + 1)); g.lineTo(X + 21, Y + 21 + w(c + 1)); g.lineTo(X, Y + 21 + w(c)); g.closePath(); g.fillStyle = (r + c) % 2 ? INK : '#fff'; g.fill(); } }
}
function drawEraser() { const e = S.eraser; if (!e) return; g.save(); g.translate(e.x - 580 + Math.sin(clock * 15) * 5, H / 2 + Math.sin(clock * 9) * 12); g.scale(-9.6, 9.6); g.rotate(0.49); rig('eraser', { lw: 0.2 }); g.restore(); }
function levelHud() {
  const V = S.level, L = V.L; g.fillStyle = 'rgba(253,254,254,.88)'; if (L.blocks) { for (const q of [[W - 150, 8, 140, 92], [W / 2 - 108, 24, 296, 40]]) { g.beginPath(); g.roundRect(...q, 14); g.fill(); } } text('Level ' + (V.i + 1), W - 26, 50, 42, INK, 0, 'right');
  if (!L.boss) { for (let i = 0; i < 3; i++) { g.save(); g.translate(W - 118 + i * 38, 76); starShape(15); g.fillStyle = V.got >> i & 1 ? '#ffd84d' : '#fff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 2.6; g.stroke(); g.restore(); } const w = 260, x = W / 2 - w / 2 + 40, k = clamp(S.p.x / L.len, 0, 1); if (!S.big) { ink([[x, 44], [x + w, 44]], 5, '#cfd6d9', false, 1, 0); ink([[x, 44], [x + w * k, 44]], 5, TEAL, false, 1, 0); g.beginPath(); g.arc(x + w * k, 44, 9, 0, 7); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 3; g.stroke(); } }
  if (S.banner > 0 && !S.big) { g.globalAlpha = clamp(S.banner * 2, 0, 1); text(L.name, W / 2, 340, 104, TEAL, -0.03, 'center'); g.globalAlpha = 1; }
}
