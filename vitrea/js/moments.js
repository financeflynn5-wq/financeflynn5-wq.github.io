// What your astronaut makes of the place, and what the map calls it.
export const PLACES = [
  ['Camp hill', -34, 352, 60], ['The great disc', 112, 74, 46], ['The spires', 193, -463, 90], ['The signpost', -400, -112, 48], ['Tiller gardens', 318, 95, 92], ['The terraces', 430, 60, 90], ['Parasol wood', -470, 25, 125], ['Ribbon canyon', -400, -330, 130], ['Ribbon canyon', -355, -500, 90], ['Crystal bowl', -262, -615, 120], ['Still lake', 30, -130, 165], ['Mirror flats', 300, -760, 260],
];
export function placeAt(x, z) { let b = 'The long meadow', s = 1; for (const [n, px, pz, r] of PLACES) { const d = Math.hypot(x - px, z - pz) / r; if (d < s) { s = d; b = n; } } return b; }
// [x, z, radius, line, seconds]
export const THOUGHTS = [
  [112, 74, 62, 'Four holes. Something blue goes in one and out the other. That is not a rock.', 6],
  [193, -463, 150, 'Metal. Two blades of it, leaning together. And there’s lettering up near the top.', 6],
  [-400, -112, 70, 'It’s a sign. In handwriting. With letters the size of my rover.', 6],
  [318, 95, 74, 'They’re farming. Rows and rows. From up here it almost looks like a picture.', 6],
  [430, 60, 74, 'Warm water, stacked in bowls. I could stay here a week.', 5],
  [-470, 25, 100, 'Trees like umbrellas. In a place with no rain.', 5],
  [-262, -615, 92, 'Oh. Oh, wow.', 4],
  [-377, -306, 40, 'Look at the bands in that rock. Somebody poured this in layers.', 5],
  [30, -130, 128, 'I can see the whole sky in it.', 4],
  [260, -700, 120, 'Water as thin as paper, all the way out. It looks like you could drive on the sky.', 6],
];
