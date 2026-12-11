# Keeping the leaderboard honest

The game runs in the player's browser, so the browser can never be fully trusted. These are the guards:

- **The database times each round.** The game tells the database when the first swing happens and when the ball
  drops. A time is only accepted if it matches the database's own clock (within 3 seconds for network delay),
  so nobody can post a time faster than the round really took.
- **Times go in through one door.** Players' games can no longer write to the `scores` table directly. They call
  `post_score`, which copies the time from a round the database timed. A round can be posted once.
- **Sanity limits.** At least 2 strokes, at least 8 seconds (15 until Dec 11, which turned away a real 14.7), penalties in steps of 10, today's hole only.
- **The recording is checked.** `post_score` takes the round's replay track and refuses a round that could not
  really have been played: a shot that goes much further than its swing allows (150 yards × power^1.3, plus 90),
  a ball that is still rolling more than 36 yards after the first 5 seconds of a shot, a ball that jumps without a
  penalty, a recording shorter or longer than the round, or fewer swings than strokes. Every real round from
  Nov 30 to Dec 10 (451 of them) passes; the "thats crazy" rounds of Dec 10 do not (a 470-yard first shot that
  rolled for 10 seconds straight into the cup).
- **The cart has to drive.** (Dec 11, `server/cart-check.sql`, already run.) The cart may only move while driving,
  no faster than 70 yd/s (real players top out at 45), not while the ball is still rolling, and it has to reach the
  ball before the next long shot. The "crazy" rounds of Dec 11 teleported the cart 150 yards in 0.02 s.
- **Every swing is replayed.** The Edge Function `post-score` (`server/post-score.ts`) re-plays each recorded swing
  (aim and power) through the game's own physics on today's hole, with the same wind, and checks the ball stops
  where the recording says, within 20 yards + 12% of the shot (30 + 12% if it clipped a tree, set piece or sail).
  So the ball can't be steered, sent over water or stopped short of trouble. It also checks the clock: each swing
  must come after the replayed ball has stopped and, after a long shot, after time to drive there (60 yd/s). All 476 real rounds from Nov 30 to
  Dec 11 pass; the "crazy" tee shots that floated over the water do not. It is built from game.js by
  `tools/build-server.mjs`, so **after any change to the ball, the holes or the set pieces, rebuild it, check it with
  `tools/check-replays.mjs`, and paste the new `post-score.ts` into Supabase** (below), or real rounds may be refused.
- **No console shortcuts.** The testing handle (`__dp`) only exists on a developer's own machine, and a copy of the
  game running anywhere but financeflynn5-wq.github.io never sends times or replays.

What is still possible: the game runs in the player's browser, so someone skilled can still change it. They can no
longer move the ball or the cart in ways the game can't, but they could still, say, aim perfectly. Replays (REPLAYS.md)
let you watch a suspicious round.

## Setting up the swing check (once)

1. In Supabase open **Edge Functions**, choose **Deploy a new function**, then **Via Editor**.
2. Name it (Supabase names it `bright-handler`, which the game calls), replace the sample code with all of `server/post-score.ts`, and **Deploy**.
3. In the function's settings, turn **off** JWT verification ("Enforce JWT verification" / "Verify JWT") and save.
   The game signs in with the publishable key, which is not a JWT.
4. Play a round to check your time goes up, then run `server/lock-to-function.sql` in a new SQL query. Until then
   the game falls back to `post_score` directly, so nothing breaks in between.

Rejected rounds show in the function's **Logs** with the swing that didn't match.

## Removing a time

In Supabase open **SQL Editor**, start a **new query**, and run (with the day and name you want gone):

```sql
delete from public.scores where day = '2026-12-10' and lower(btrim(name)) = 'thats crazy';
```

Or delete the row in the **Table Editor**. Their replays can stay, so you can still watch them.

## Setup

In Supabase open **SQL Editor**, start a **new query**, paste all of this and press **Run**. It is safe to run
more than once and it does not change or remove any existing times.

```sql
create table if not exists public.rounds (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  device text not null check (char_length(device) between 8 and 64),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  score numeric, strokes int, penalties int,
  posted boolean not null default false
);
create index if not exists rounds_started on public.rounds (started_at);
alter table public.rounds enable row level security;
revoke all on public.rounds from anon, authenticated;

-- Allow fast legitimate rounds and rounds with many penalties.
alter table public.scores drop constraint if exists scores_score_check;
alter table public.scores add constraint scores_score_check check (score between 15 and 3600);
alter table public.scores drop constraint if exists scores_penalties_check;
alter table public.scores add constraint scores_penalties_check check (penalties between 0 and 600);

-- First swing: the database notes the time.
create or replace function public.start_round(device text) returns uuid
language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  delete from public.rounds where started_at < now() - interval '3 days';
  insert into public.rounds (day, device) values ((now() at time zone 'America/New_York')::date, start_round.device)
    returning id into new_id;
  return new_id;
end $$;

-- Ball in the hole: the claimed time must match the database's clock.
create or replace function public.finish_round(round uuid, score numeric, strokes int, penalties int) returns boolean
language plpgsql security definer set search_path = public as $$
declare r public.rounds; elapsed numeric;
begin
  select * into r from public.rounds where id = finish_round.round and finished_at is null for update;
  if not found then raise exception 'unknown round'; end if;
  elapsed := extract(epoch from now() - r.started_at);
  if strokes < 2 or strokes > 60 or penalties < 0 or penalties > 600 or penalties % 10 <> 0 then raise exception 'not a real round'; end if;
  if abs((score - penalties) - elapsed) > 3 or score < 15 or score > 3600 then raise exception 'time does not match'; end if;
  update public.rounds set finished_at = now(), score = finish_round.score, strokes = finish_round.strokes, penalties = finish_round.penalties
    where id = r.id;
  return true;
end $$;

-- Looks at a round's recording and says what is wrong with it, or null if it could really have been played.
-- A track is flat lists of whole numbers: b = ball [time, x, y, z], h = swings [time, direction, power].
-- Times are 1/100 s from the first swing, positions 1/10 yard (see Replays in game.js).
create or replace function public.track_problem(track jsonb, strokes int, played numeric, penalties int)
returns text language plpgsql immutable set search_path = public as $$
declare
  b jsonb := track->'b'; h jsonb := track->'h';
  nb int; nh int; shots int; k int; i int;
  t int; x numeric; y numeric; pt int; px numeric; py numeric; step numeric;
  s int; e int; p numeric; sx numeric; sy numeric; ex numeric; ey numeric; late numeric; jumps int := 0;
begin
  if jsonb_typeof(b) is distinct from 'array' or jsonb_typeof(h) is distinct from 'array' then return 'no recording'; end if;
  nb := jsonb_array_length(b); nh := jsonb_array_length(h); shots := nh / 3;
  if nb < 8 or nb % 4 <> 0 or nh % 3 <> 0 or shots < strokes or shots > 200 then return 'recording does not match the round'; end if;
  -- the recording has to last as long as the round did
  if abs((b->>(nb - 4))::numeric / 100 - played) > 3 then return 'recording is the wrong length'; end if;

  -- The ball can only jump (be put back) when it went in the water or out of bounds.
  for i in 1 .. nb / 4 - 1 loop
    t := (b->>(i * 4))::int; pt := (b->>(i * 4 - 4))::int;
    step := sqrt(((b->>(i * 4 + 1))::numeric - (b->>(i * 4 - 3))::numeric) ^ 2 + ((b->>(i * 4 + 2))::numeric - (b->>(i * 4 - 2))::numeric) ^ 2) / 10;
    if t < pt then return 'recording runs backwards'; end if;
    if step > 3 and step / greatest(t - pt, 1) * 100 > 150 then jumps := jumps + 1; end if;
  end loop;
  if jumps > penalties / 10 then return 'the ball jumped'; end if;

  for k in 0 .. shots - 1 loop
    s := (h->>(k * 3))::int;
    p := least(1, greatest(0.01, (h->>(k * 3 + 2))::numeric / 100));
    e := case when k < shots - 1 then (h->>(k * 3 + 3))::int else 2147483647 end;
    if e < s then return 'swings out of order'; end if;
    sx := null; ex := null; late := 0; px := null;
    for i in 0 .. nb / 4 - 1 loop
      t := (b->>(i * 4))::int;
      exit when t >= e;
      x := (b->>(i * 4 + 1))::numeric / 10; y := (b->>(i * 4 + 2))::numeric / 10;
      if t <= s or sx is null then sx := x; sy := y; end if; -- where the ball was when it was hit
      ex := x; ey := y;                                       -- where it was before the next swing
      -- After 5 seconds a real shot has landed and is slowing down: it rolls on a few yards, not hundreds.
      if t >= s + 500 and px is not null then
        step := sqrt((x - px) ^ 2 + (y - py) ^ 2);
        if step / greatest(t - pt, 1) * 100 <= 150 then late := late + step; end if;
      end if;
      px := x; py := y; pt := t;
    end loop;
    -- A swing of power p goes 150 * p^1.3 yards on the flat. Real rounds since Nov 30 never beat that by more than
    -- 59 yards (full swing, strong tailwind, long roll); 90 leaves room for a lucky bounce.
    if ex is not null and sqrt((ex - sx) ^ 2 + (ey - sy) ^ 2) > 150 * p ^ 1.3 + 90 then return 'a shot went too far'; end if;
    if late > 36 then return 'the ball kept rolling'; end if;
  end loop;
  return null;
end $$;
revoke all on function public.track_problem(jsonb, int, numeric, int) from public;

-- Put a finished round on the board, once, and only with a recording that could really have been played.
drop function if exists public.post_score(uuid, text);
create or replace function public.post_score(round uuid, name text, track jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare r public.rounds; problem text;
begin
  select * into r from public.rounds where id = post_score.round and finished_at is not null and not posted for update;
  if not found then raise exception 'unknown round'; end if;
  if r.day <> (now() at time zone 'America/New_York')::date then raise exception 'that hole is closed'; end if;
  problem := public.track_problem(post_score.track, r.strokes, r.score - r.penalties, r.penalties);
  if problem is not null then
    update public.rounds set posted = true where id = r.id; -- a rejected round cannot be tried again
    raise warning 'round % not accepted: %', r.id, problem;  -- shows in Supabase's Postgres logs
    return false;
  end if;
  insert into public.scores (day, name, score, strokes, penalties, device)
    values (r.day, btrim(post_score.name), r.score, r.strokes, r.penalties, r.device);
  update public.rounds set posted = true where id = r.id;
  return true;
end $$;

revoke all on function public.start_round(text), public.finish_round(uuid, numeric, int, int), public.post_score(uuid, text, jsonb) from public;
grant execute on function public.start_round(text), public.finish_round(uuid, numeric, int, int), public.post_score(uuid, text, jsonb) to anon, authenticated;

-- From now on the game can read times but only add them through post_score.
revoke insert, update, delete on public.scores from anon, authenticated;
drop policy if exists "Anyone can add a time for today" on public.scores;

notify pgrst, 'reload schema';
```
