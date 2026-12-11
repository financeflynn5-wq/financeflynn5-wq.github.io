// Replays a round's swings through the game's own ball physics and says whether the recording could really
// have been played. The physics (PHYSICS below) is copied out of game.js by tools/build-server.mjs.
const at = (a, t) => { let x = a[1] / 10, y = a[2] / 10; for (let i = 0; i < a.length; i += 4) { if (a[i] > t) break; x = a[i + 1] / 10; y = a[i + 2] / 10; } return { x, y }; };
function fly(st, dir, p, t0, off, bladeT0) {
  const b = { x: st.x, y: st.y, z: 0, vx: 0, vy: 0, vz: 0, air: false };
  launch(b, Math.cos(dir), Math.sin(dir), p);
  let t = t0, ev = null, touchy = false;
  for (let i = 0; i < 2400 && !ev; i++) { // 40 s at 60 fps, as the game steps it
    const tt = t + off, w = H.wind;
    BLADE_T = bladeT0 + t;
    ev = stepPhysics(b, 1 / 60, { angle: w.angle + 0.3 * Math.sin(tt * 0.21 + w.mph), mph: Math.max(0, w.mph * (1 + 0.45 * Math.sin(tt * 0.47 + w.angle))) });
    if (b.bonk || b.swat || b.hitTree) touchy = true;
    t += 1 / 60;
  }
  const took = t - t0; // how long the ball was moving
  if (ev === "water" || ev === "ob") return { x: st.x, y: st.y, touchy, took, wet: true }; // put back where it was hit
  return { x: b.x, y: b.y, touchy, took };
}
// Runs f with nothing on the hole for a ball in the air to hit.
function ghost(f) {
  const keep = [H.solids, H.blades, H.obstacles];
  H.solids = []; H.blades = []; H.obstacles = H.obstacles.filter((o) => o.kind !== "tree");
  try { return f(); } finally { [H.solids, H.blades, H.obstacles] = keep; }
}
// How far from the recorded spot a replayed shot may stop. Real rounds Nov 30 to Dec 11 all fit this; a shot that
// clips a tree, a set piece or a windmill sail is chaotic, so it gets more room.
const tolerance = (travel, touchy) => (touchy ? 30 : 20) + 0.12 * travel;

// day: the hole's date. track: the recording (see Replays in game.js). Returns null, or what is wrong.
export function shotProblem(day, track) {
  H = generateHole(day);
  const b = track && track.b, h = track && track.h;
  if (!Array.isArray(b) || !Array.isArray(h) || b.length < 8 || h.length < 3 || h.length % 3) return "no recording";
  const n = h.length / 3;
  if (n > 200) return "too many swings";
  // w = how long after the round's screen opened the first swing came, in 1/100 s: the wind's gusts run from then.
  // Older games do not send it, so a spread of times is tried.
  const offs = Number.isFinite(track.w) ? [track.w / 100] : Array.from({ length: 31 }, (_, i) => i * 4);
  // Where a windmill's sails are depends on each phone's clock, so a few positions are tried for shots near one.
  const spin = H.blades.length ? Math.abs(H.blades[0].spin) || 1 : 1;
  const bladeTs = H.blades.length ? [0, 1, 2, 3, 4, 5].map((i) => (i * Math.PI) / 12 / spin) : [0];
  let worst = null;
  for (const off of offs) {
    let bad = null;
    for (let k = 0; k < n && !bad; k++) {
      const s = h[k * 3], st = at(b, s), end = k + 1 < n ? at(b, h[k * 3 + 3]) : { x: H.cup.x, y: H.cup.y };
      const travel = Math.hypot(end.x - st.x, end.y - st.y), dir = h[k * 3 + 1] / 100, p = h[k * 3 + 2] / 100;
      let ok = false, err = Infinity, fit = null;
      // The recording rounds the aim and power to 1/100, so the nearby values are tried too.
      search: for (const dd of [0, -0.005, 0.005]) for (const dp of [0, -0.005, 0.005]) for (const bt of bladeTs) {
        const r = fly(st, dir + dd, Math.max(0.01, Math.min(1, p + dp)), s / 100, off, bt);
        const e = Math.hypot(r.x - end.x, r.y - end.y);
        err = Math.min(err, e);
        if (e <= tolerance(travel, r.touchy)) { ok = true; fit = r; break search; }
      }
      // A shot that only just clipped a tree, a set piece or a sail in the replay may have just cleared it for real.
      if (!ok) ok = ghost(() => [0, -0.005, 0.005].some((dd) => {
        const r = fly(st, dir + dd, Math.max(0.01, Math.min(1, p)), s / 100, off, 0);
        fit = r;
        return Math.hypot(r.x - end.x, r.y - end.y) <= tolerance(travel, false);
      }));
      // Time: the next swing can only come once the ball has stopped and, after a long shot, the cart has been driven
      // to it. Carts average well under 60 yd/s even with boosters and loops; walking covers the first 30 yards.
      if (ok && k + 1 < n) { // (the round's own clock already covers the last shot)
        const next = h[k * 3 + 3] / 100;
        const putting = terrainAt(H, st.x, st.y) === "green" || dist(st.x, st.y, H.green.x, H.green.y) < H.green.r + 10;
        const drive = fit.wet || putting ? 0 : Math.max(0, travel - 30) / 60;
        const need = Math.max(0, fit.took - 0.5) + drive;
        if (next - s / 100 < need) bad = { k, fast: true, took: (next - s / 100).toFixed(1), need: need.toFixed(1) };
      }
      if (!ok) bad = { k, err: Math.round(err), travel: Math.round(travel) };
    }
    if (!bad) return null;
    if (!worst || bad.k > worst.k) worst = bad;
  }
  if (worst.fast) return `swing ${worst.k + 2} came too soon (${worst.took} s after the one before; the ball and cart need ${worst.need} s)`;
  return `swing ${worst.k + 1} does not match the game (${worst.err} yd off on a ${worst.travel} yd shot)`;
}
