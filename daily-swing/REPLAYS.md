# Replays

Every finished round on the day's hole is recorded: where the ball and the cart were, and each swing.
The replay page plays all of a day's rounds at the same time, each starting on its first swing.

- Open it at `daily-swing/?replay`. Add `&date=2026-11-28` to start on another day.
- Players' games can only add recordings. Reading them needs your passcode, which the database checks.
  The passcode is not in the game's code, so keep it out of this repository too.
- Only rounds played after this was set up have a recording. The leaderboard is a separate table and is not touched.

## Setup

In Supabase open **SQL Editor**, start a **new query**, paste all of this, put your own long passcode in place of
`PUT-YOUR-PASSCODE-HERE`, and press **Run** (it is safe to run more than once):

```sql
create table if not exists public.replays (
  id bigint generated always as identity primary key,
  day date not null,
  name text not null check (char_length(name) between 1 and 12),
  score numeric not null check (score between 0 and 100000),
  strokes int not null check (strokes between 1 and 1000),
  penalties int not null default 0 check (penalties >= 0),
  device text not null check (char_length(device) between 8 and 64),
  track jsonb not null check (length(track::text) < 300000),
  created_at timestamptz not null default now()
);
create index if not exists replays_day_score on public.replays (day, score);

alter table public.replays enable row level security;

-- Players can add a recording for today's hole. There is no policy for reading, so they cannot read any.
revoke all on public.replays from anon, authenticated;
grant insert on public.replays to anon;
drop policy if exists "Anyone can add a replay for today" on public.replays;
create policy "Anyone can add a replay for today" on public.replays
  for insert with check (day = (now() at time zone 'America/New_York')::date);

-- The passcode lives in a table nobody can read from outside.
create table if not exists public.replay_passcode (code text not null);
alter table public.replay_passcode enable row level security;
revoke all on public.replay_passcode from anon, authenticated;
delete from public.replay_passcode;
insert into public.replay_passcode values ('PUT-YOUR-PASSCODE-HERE');

-- The replay page asks for a day's recordings through this, and gets them only with the right passcode.
create or replace function public.get_replays(d date, code text)
returns table (name text, score numeric, strokes int, penalties int, track jsonb, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.replay_passcode p where p.code = get_replays.code) then
    raise exception 'wrong passcode';
  end if;
  return query select r.name, r.score, r.strokes, r.penalties, r.track, r.created_at
    from public.replays r where r.day = d order by r.score, r.created_at limit 200;
end $$;
revoke all on function public.get_replays(date, text) from public;
grant execute on function public.get_replays(date, text) to anon, authenticated;
```

## Good to know

- To change the passcode: `update public.replay_passcode set code = 'new-passcode';`
- To make replays public later, the passcode check can be dropped from `get_replays` and a link added to the game.
- A recording is about 10 KB. To clear old ones: `delete from public.replays where day < '2027-01-01';`
- Every round of a day is loaded (the database sends up to 200). Up to 60 play at once to start: every player's best round, then the fastest other tries. **Everyone** in the Players panel plays every round.
- The 🏷 button sets the name tags: Stacked (tags that would overlap are lifted into a column), Overlap (each tag stays above its player), or Off (only the player you follow keeps a tag).
