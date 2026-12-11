// Runs the server's swing check on saved replays, to make sure real rounds pass before the check changes.
//   node daily-swing/tools/build-server.mjs --module
//   node daily-swing/tools/check-replays.mjs day1.json day2.json ...   (each the JSON that rpc/get_replays returns,
//   with the date in the file name)
import fs from "node:fs";
const { shotProblem } = await import(new URL("../server/physics.mjs", import.meta.url));
let n = 0, bad = 0;
for (const f of process.argv.slice(2)) {
  const day = f.match(/\d{4}-\d\d-\d\d/)[0];
  for (const r of JSON.parse(fs.readFileSync(f, "utf8"))) {
    n++;
    const p = shotProblem(day, r.track);
    if (p) { bad++; console.log(day, r.name, r.score, p); }
  }
}
console.log(`${n} rounds, ${bad} turned away`);
