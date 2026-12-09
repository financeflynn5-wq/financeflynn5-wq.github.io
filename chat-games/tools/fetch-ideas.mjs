// Reads one day of game ideas from Flynn's Discord idea channel and saves them to
// chat-games/ideas/YYYY-MM-DD.json for the daily game build.
//
// Runs in GitHub Actions (see .github/workflows/chat-game-ideas.yml). Needs:
//   DISCORD_BOT_TOKEN   repository secret: the read-only bot's token
//   DISCORD_CHANNEL_ID  repository variable: the idea channel's id
//   IDEA_DATE           optional: which New York date to read (default: yesterday)
//
// The saved file holds display names and message text only. No Discord ids, no
// tokens, no links to accounts.

import { mkdir, writeFile } from "node:fs/promises";

const TOKEN = process.env.DISCORD_BOT_TOKEN;
const CHANNEL = process.env.DISCORD_CHANNEL_ID;
const TZ = "America/New_York";
const MAX_IDEA = 1500; // a run of posts from one person becomes one idea, cut to this length
const MAX_IDEAS = 300;

if (!TOKEN || !/^\d{15,21}$/.test(CHANNEL || "")) {
  console.error("Set the DISCORD_BOT_TOKEN secret and the DISCORD_CHANNEL_ID variable first (see chat-games/SETUP.md).");
  process.exit(1);
}

// The New York calendar date for a moment in time, as YYYY-MM-DD.
const nyDate = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(t);

const day = process.env.IDEA_DATE || nyDate(new Date(Date.now() - 24 * 3600 * 1000));
if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("IDEA_DATE must look like 2026-12-08");

async function discord(path) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await fetch("https://discord.com/api/v10" + path, {
      headers: { Authorization: "Bot " + TOKEN, "User-Agent": "DiscordBot (https://financeflynn5-wq.github.io, 1.0)" },
    });
    if (r.status === 429) {
      const wait = Number((await r.json()).retry_after || 1);
      await new Promise((res) => setTimeout(res, wait * 1000 + 250));
      continue;
    }
    if (!r.ok) throw new Error(`Discord said ${r.status} for ${path}: ${(await r.text()).slice(0, 200)}`);
    return r.json();
  }
  throw new Error("Discord kept rate limiting");
}

// Walk back from newest to oldest until we pass the start of the day.
const msgs = [];
let before = "";
for (let page = 0; page < 50; page++) {
  const batch = await discord(`/channels/${CHANNEL}/messages?limit=100${before ? "&before=" + before : ""}`);
  if (!batch.length) break;
  let passed = false;
  for (const m of batch) {
    const d = nyDate(new Date(m.timestamp));
    if (d < day) { passed = true; break; }
    if (d === day) msgs.push(m);
  }
  if (passed || batch.length < 100) break;
  before = batch[batch.length - 1].id;
}

msgs.sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));

const clean = (m) => {
  const names = new Map((m.mentions || []).map((u) => [u.id, u.global_name || u.username]));
  return (m.content || "")
    .replace(/<@!?(\d+)>/g, (_, id) => "@" + (names.get(id) || "someone"))
    .replace(/<#\d+>|<@&\d+>/g, "")
    .replace(/<a?:(\w+):\d+>/g, ":$1:")
    .trim();
};

// Leave out the worst stuff before anything is saved. Discord AutoMod and the daily
// build filter too; this is a last net so slurs never land in the public repo.
const DROP = [
  /n[i1!|]gg/i, /f[a@]gg?[o0]t/i, /\bf[a@]gs?\b/i, /\br[e3]t[a@]rd/i, /tr[a@]nn(y|ie)/i, /\bkys\b/i, /kill\s*(ur|your)\s*self/i,
  /\bc[o0]ck/i, /\bp[o0]rn/i, /\bnud(e|es)\b/i, /\bh[e3]il\s*h[i1]tler/i, /\bnsfw\b/i,
];
// Personal info and links never make it into an idea.
const redact = (t) =>
  t.replace(/https?:\/\/\S+|www\.\S+|discord\.gg\/\S+/gi, "[link]")
    .replace(/[\w.%+-]+@[\w.-]+\.[a-z]{2,}/gi, "[email]")
    .replace(/(\+?\d[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g, "[number]");

// Chat votes with 👍 (or 🔥, ⬆️, ❤️).
const UP = new Set(["👍", "🔥", "⬆️", "❤️"]);
const upvotes = (m) =>
  (m.reactions || []).reduce((n, r) => n + (UP.has(r.emoji?.name) ? Math.max(0, r.count - (r.me ? 1 : 0)) : 0), 0);

// No back-to-back posts: posts in a row from the same person count as one idea.
const ideas = [];
let lastAuthor = null;
for (const m of msgs) {
  if (m.author?.bot || m.webhook_id) continue;
  if (m.type !== 0 && m.type !== 19) continue; // normal messages and replies only
  const text = redact(clean(m));
  if (!text || DROP.some((re) => re.test(text))) continue;
  const votes = upvotes(m);
  if (m.author.id === lastAuthor) {
    const prev = ideas[ideas.length - 1];
    prev.text = (prev.text + "\n" + text).slice(0, MAX_IDEA);
    prev.votes += votes;
    continue;
  }
  lastAuthor = m.author.id;
  ideas.push({ name: (m.member?.nick || m.author.global_name || m.author.username || "someone").slice(0, 40), text: text.slice(0, MAX_IDEA), votes });
}

const out = { date: day, count: Math.min(ideas.length, MAX_IDEAS), ideas: ideas.slice(0, MAX_IDEAS).map((x, i) => ({ n: i + 1, ...x })) };
await mkdir("chat-games/ideas", { recursive: true });
await writeFile(`chat-games/ideas/${day}.json`, JSON.stringify(out, null, 2) + "\n");
console.log(`Saved ${out.count} ideas for ${day} (from ${msgs.length} messages).`);
