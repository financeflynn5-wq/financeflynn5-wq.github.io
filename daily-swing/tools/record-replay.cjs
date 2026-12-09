#!/usr/bin/env node
// Records a day's replay to an MP4, frame by frame, with the game's own replay viewer (see REPLAYS.md).
//
//   node daily-swing/tools/record-replay.cjs --date 2026-12-07 --format shorts --out shorts.mp4
//
// --format shorts  9:16, 1080x1920, about 32 s: speed-ramped, Top 3 name plates, winner spotlight, Top 3 board (?replay&shorts)
// --format stream  16:9, 1920x1080, every round at real speed with name tags, like the interactive viewer
// --len 32         Shorts length in seconds (15 to 90)        --fps 60      frames per second (Shorts default 60, stream 30)
// --top 3          how many players the Short names (1 to 5)
// --speed 1        stream playback speed                       --workers 4   browsers rendering at once
// --stills 2,10,20 only save pictures at these seconds (PNG files next to --out), to check a cut quickly
// --rows file.json the day's rounds, as get_replays returns them. Without it the rounds are fetched with the
//                  passcode in the REPLAY_CODE environment variable. Never put the passcode in this repository.
//
// Needs Node, Playwright with Chromium, and ffmpeg. The page runs on a local server, the rounds are handed to it
// directly, and every other database call gets an empty answer, so nothing is written to the real tables.
// Time inside the page is fake: each frame moves the clock on by exactly 1/fps, so the video is smooth however slow
// the machine is.
"use strict";
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os"), { execFileSync } = require("child_process");
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = require("@playwright/test")); }

const arg = (name, def) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : def; };
const ROOT = path.resolve(__dirname, "..", ".."); // the site
const date = arg("date", new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" }));
const format = arg("format", "shorts");
if (!["shorts", "stream"].includes(format)) throw new Error("--format is shorts or stream");
const shorts = format === "shorts";
const fps = +arg("fps", shorts ? 60 : 30), len = +arg("len", 32), speed = +arg("speed", 1), workers = Math.max(1, +arg("workers", 4));
const top = Math.max(1, Math.min(5, Math.round(+arg("top", 3)) || 3));
const out = path.resolve(arg("out", `daily-swing-${shorts ? "shorts" : "replay"}-${date}.mp4`));
const [VW, VH] = shorts ? [1080, 1920] : [1920, 1080];
const WARM = 2; // seconds rendered unseen before each worker's first frame, so the camera has settled

async function rows() {
  const file = arg("rows");
  if (file) return JSON.parse(fs.readFileSync(file, "utf8"));
  const code = process.env.REPLAY_CODE;
  if (!code) throw new Error("Give --rows file.json or set REPLAY_CODE");
  const src = fs.readFileSync(path.join(ROOT, "daily-swing", "game.js"), "utf8");
  const [, url, key] = src.match(/const BOARD = \{ url: "([^"]+)", key: "([^"]+)"/);
  const r = await fetch(url + "/rest/v1/rpc/get_replays", { method: "POST", headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ d: date, code }) });
  if (!r.ok) throw new Error("get_replays: " + r.status + " " + (await r.text()));
  return r.json();
}

function serve() {
  const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".hdr": "application/octet-stream", ".json": "application/json", ".svg": "image/svg+xml" };
  const server = http.createServer((req, res) => {
    let p = path.normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (p.endsWith("/")) p += "index.html";
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

// Fake time: requestAnimationFrame waits for __step(ms), and performance.now / Date.now read the fake clock.
const CLOCK = () => {
  let now = 0, queue = [];
  const t0 = Date.now();
  performance.now = () => now;
  Date.now = () => t0 + now;
  window.requestAnimationFrame = (cb) => { queue.push(cb); return queue.length; };
  window.__step = (ms) => { now = ms; const q = queue; queue = []; for (const cb of q) cb(now); };
};

async function openPage(browser, port, data) {
  const page = await browser.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.addInitScript(CLOCK);
  await page.route("**/rest/v1/**", (route) => {
    const body = route.request().url().includes("rpc/get_replays") ? JSON.stringify(data) : "[]";
    route.fulfill({ status: 200, contentType: "application/json", body });
  });
  // The passcode in this link is a stand-in: the rounds come from the route above.
  const q = `replay=local-render&date=${date}&rec&q=high` + (shorts ? `&shorts&len=${len}&top=${top}` : "");
  await page.goto(`http://127.0.0.1:${port}/daily-swing/?${q}`);
  await page.waitForFunction(() => window.__dp && window.__dp.RP.runs.length > 0 && (!window.__dp.SH.on || window.__dp.SH.plan), null, { timeout: 60000 });
  for (let i = 0; i < 20; i++) await page.evaluate((ms) => window.__step(ms), i); // let textures and shaders settle
  return page;
}

(async () => {
  const data = await rows();
  if (!data.length) throw new Error(`No rounds on ${date}`);
  const server = await serve(), port = server.address().port;
  // One browser per worker: pages in one browser share its single (software) GPU process, which would be the bottleneck.
  const launch = () => chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const browser = await launch();
  const probe = await openPage(browser, port, data);
  const info = await probe.evaluate(() => ({ sh: window.__dp.SH.vEnd, dur: window.__dp.RP.dur / 100, rounds: window.__dp.RP.runs.length,
    top: window.__dp.SH.top.map((r) => `${r.rank}. ${r.name} ${r.score}`),
    marks: window.__dp.SH.plan ? `others fade at ${window.__dp.SH.vPhase.toFixed(1)} s, winning putt at ${window.__dp.SH.vWin.toFixed(1)} s, board at ${window.__dp.SH.vBoard.toFixed(1)} s` : "" }));
  await probe.close();
  const secs = shorts ? info.sh : info.dur / speed + 2;
  const total = Math.ceil(secs * fps);
  console.log(`${date}: ${info.rounds} rounds, ${secs.toFixed(1)} s, ${total} frames at ${VW}x${VH} ${fps} fps` + (shorts ? `\n${info.marks}\n${info.top.join("\n")}` : ""));

  if (arg("stills")) { // a few pictures instead of a video
    const page = await openPage(browser, port, data);
    let f = 0;
    for (const at of arg("stills").split(",").map(Number).sort((a, b) => a - b)) {
      const to = Math.round(at * fps);
      for (f = Math.max(f, to - WARM * fps); f <= to; f++) await page.evaluate(({ f, fps, shorts, speed }) => {
        const { SH, RP } = window.__dp, vt = f / fps;
        if (shorts) SH.vt = Math.min(vt, SH.vEnd); else RP.t = Math.min(RP.dur, vt * speed * 100);
        window.__step(1000 + vt * 1000);
      }, { f, fps, shorts, speed });
      const file = out.replace(/\.mp4$/, "") + `-${at}s.png`;
      await page.screenshot({ path: file });
      console.log("Saved " + file);
    }
    await browser.close(); server.close();
    return;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "replay-frames-"));
  const per = Math.ceil(total / workers), started = Date.now();
  let done = 0;
  await Promise.all(Array.from({ length: workers }, async (_, w) => {
    const from = w * per, to = Math.min(total, from + per);
    if (from >= to) return;
    const own = await launch(), page = await openPage(own, port, data);
    const warm = Math.max(0, from - WARM * fps);
    for (let f = warm; f < to; f++) {
      await page.evaluate(({ f, fps, shorts, speed, snap }) => {
        const { SH, RP, cam } = window.__dp, vt = f / fps;
        if (shorts) SH.vt = Math.min(vt, SH.vEnd); else RP.t = Math.min(RP.dur, vt * speed * 100);
        if (snap) cam.snap = true;
        window.__step(1000 + vt * 1000);
      }, { f, fps, shorts, speed, snap: f === warm });
      if (f < from) continue;
      await page.screenshot({ path: path.join(dir, String(f).padStart(6, "0") + ".jpg"), type: "jpeg", quality: 92 });
      if (++done % 100 === 0) {
        const left = ((Date.now() - started) / done) * (total - done) / 60000;
        console.log(`${done}/${total} frames, about ${left.toFixed(0)} min left`);
      }
    }
    await own.close();
  }));
  await browser.close(); server.close();
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(dir, "%06d.jpg"),
    "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: "inherit" });
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`Saved ${out} (${((Date.now() - started) / 60000).toFixed(1)} min)`);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
