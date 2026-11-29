# Keeping the leaderboard honest

The game runs in the player's browser, so the browser can never be fully trusted. These are the guards:

- **The database times each round.** The game tells the database when the first swing happens and when the ball
  drops. A time is only accepted if it matches the database's own clock (within 3 seconds for network delay),
  so nobody can post a time faster than the round really took.
- **Times go in through one door.** Players' games can no longer write to the `scores` table directly. They call
  `post_score`, which copies the time from a round the database timed. A round can be posted once.
- **Sanity limits.** At least 2 strokes, at least 15 seconds, penalties in steps of 10, today's hole only.
- **No console shortcuts.** The testing handle (`__dp`) only exists on a developer's own machine.

What is still possible: someone skilled can alter the game in their own browser (for example to steer the ball),
as long as the round really takes as long as the time they post. Replays (REPLAYS.md) let you watch a suspicious
round. To remove a time, delete its row in Supabase's Table Editor.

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

-- Put a finished round on the board, once.
create or replace function public.post_score(round uuid, name text) returns boolean
language plpgsql security definer set search_path = public as $$
declare r public.rounds;
begin
  select * into r from public.rounds where id = post_score.round and finished_at is not null and not posted for update;
  if not found then raise exception 'unknown round'; end if;
  if r.day <> (now() at time zone 'America/New_York')::date then raise exception 'that hole is closed'; end if;
  insert into public.scores (day, name, score, strokes, penalties, device)
    values (r.day, btrim(post_score.name), r.score, r.strokes, r.penalties, r.device);
  update public.rounds set posted = true where id = r.id;
  return true;
end $$;

revoke all on function public.start_round(text), public.finish_round(uuid, numeric, int, int), public.post_score(uuid, text) from public;
grant execute on function public.start_round(text), public.finish_round(uuid, numeric, int, int), public.post_score(uuid, text) to anon, authenticated;

-- From now on the game can read times but only add them through post_score.
revoke insert, update, delete on public.scores from anon, authenticated;
drop policy if exists "Anyone can add a time for today" on public.scores;

notify pgrst, 'reload schema';
```
