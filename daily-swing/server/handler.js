// The Supabase Edge Function "post-score": the game sends a finished round here instead of straight to post_score.
// It replays every swing through the game's physics, then hands the round to post_score with the secret key.
const URL_ = Deno.env.get("SUPABASE_URL");
const KEY = (() => {
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); if (k.default) return k.default; } catch { /* older project */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
})();
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "apikey, authorization, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const db = (path, body) => fetch(`${URL_}/rest/v1/${path}`, {
  method: body ? "POST" : "GET",
  headers: { apikey: KEY, ...(KEY.startsWith("sb_") ? {} : { Authorization: `Bearer ${KEY}` }), "Content-Type": "application/json" },
  body: body ? JSON.stringify(body) : undefined,
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);
  let input;
  try { input = await req.json(); } catch { return reply({ error: "bad request" }, 400); }
  const { round, name, track } = input || {};
  if (typeof round !== "string" || !/^[0-9a-f-]{36}$/.test(round) || typeof name !== "string") return reply({ error: "bad request" }, 400);
  const rows = await (await db(`rounds?id=eq.${round}&select=day,score,penalties`)).json();
  if (!Array.isArray(rows) || !rows.length) return reply({ error: "unknown round" }, 400);
  // The recording must last as long as the time being claimed (real games agree to 0.05 s), so a made-up recording
  // has to fit the swing check's clock as well.
  const b = track && track.b, played = rows[0].score - rows[0].penalties;
  const length = Array.isArray(b) && b.length >= 4 ? b[b.length - 4] / 100 : -1;
  const problem = !(Math.abs(length - played) <= 0.5) ? "the recording is not as long as the round" : shotProblem(rows[0].day, track);
  // A round that fails is closed by sending it to post_score with no recording (post_score turns it away for good).
  const res = await db("rpc/post_score", { round, name, track: problem ? null : track });
  const ok = res.ok ? await res.json() : false;
  if (problem) console.log(`round ${round} not accepted: ${problem}`); // shows in the function's logs
  return reply(problem ? false : ok);
});
