-- Daily Swing anti-cheat, part 2 (2026-12-11): the cart has to really drive to the ball.
-- "crazy" got past the Dec 10 checks by teleporting the cart ~150 yards to the ball in 0.02 s, skipping
-- the drive. The Dec 10 check only looked at the ball. This adds cart checks to track_problem; post_score
-- already calls it, so nothing else changes. Tested against every replay from Nov 28 to Dec 11.

-- Where a track (flat [time, x, y, z-or-heading] list) was at time t, in yards: the last key at or before t.
create or replace function public.track_at(arr jsonb, t int, out x numeric, out y numeric)
language plpgsql immutable set search_path = public as $$
declare n int := jsonb_array_length(arr); i int := 0;
begin
  x := (arr->>1)::numeric / 10; y := (arr->>2)::numeric / 10;
  while i < n loop
    exit when (arr->>i)::int > t;
    x := (arr->>(i + 1))::numeric / 10; y := (arr->>(i + 2))::numeric / 10;
    i := i + 4;
  end loop;
end $$;
revoke all on function public.track_at(jsonb, int) from public;

-- What is wrong with the cart in a recording, or null.
-- m = [time, mode] (0 aim, 1 ball flying, 2 driving, 3 done), c = cart [time, x, y, heading], h = swings.
create or replace function public.cart_problem(track jsonb)
returns text language plpgsql immutable set search_path = public as $$
declare
  b jsonb := track->'b'; c jsonb := track->'c'; m jsonb := track->'m'; h jsonb := track->'h';
  nc int; nm int; nb int; j int; k int; i int;
  ts int; te int; mode int; d numeric; pt int; step numeric; crawl numeric;
  c0 record; c1 record; p0 record; p1 record; cp record;
begin
  if jsonb_typeof(c) is distinct from 'array' or jsonb_typeof(m) is distinct from 'array' then return 'no cart recording'; end if;
  nc := jsonb_array_length(c); nm := jsonb_array_length(m); nb := jsonb_array_length(b);
  if nc < 4 or nc % 4 <> 0 or nm < 2 or nm % 2 <> 0 then return 'no cart recording'; end if;
  for i in 1 .. nc / 4 - 1 loop
    if (c->>(i * 4))::int < (c->>(i * 4 - 4))::int then return 'cart recording runs backwards'; end if;
  end loop;

  for j in 0 .. nm / 2 - 1 loop
    ts := (m->>(j * 2))::int; mode := (m->>(j * 2 + 1))::int;
    te := case when j < nm / 2 - 1 then (m->>(j * 2 + 2))::int else ts end;
    if te < ts then return 'modes out of order'; end if;
    select * into c0 from public.track_at(c, ts); select * into c1 from public.track_at(c, te);
    d := sqrt((c1.x - c0.x) ^ 2 + (c1.y - c0.y) ^ 2);
    if mode = 2 then
      -- Real carts never beat 45 yd/s over a drive (boosters and loops included); 70 leaves room.
      if d - 10 > 70 * greatest(te - ts, 1) / 100.0 then return 'the cart went too fast'; end if;
      -- You drive after the ball stops: it must not be rolling along while you drive.
      -- (A jump back to where it was hit, as when it lands somewhere it cannot be played, is not counted.)
      crawl := 0; pt := null;
      for i in 0 .. nb / 4 - 1 loop
        continue when (b->>(i * 4))::int <= ts;
        exit when (b->>(i * 4))::int > te;
        if i > 0 then
          step := sqrt(((b->>(i * 4 + 1))::numeric - (b->>(i * 4 - 3))::numeric) ^ 2
                     + ((b->>(i * 4 + 2))::numeric - (b->>(i * 4 - 2))::numeric) ^ 2) / 10;
          if step < 5 then crawl := crawl + step; end if;
        end if;
      end loop;
      if crawl > 10 then return 'the ball was moving while driving'; end if;
    elsif d > 10 then
      return 'the cart moved without driving';
    end if;
  end loop;

  -- To hit the ball again after a long shot you must have driven to it (real rounds: cart within 42 yd).
  for k in 1 .. jsonb_array_length(h) / 3 - 1 loop
    select * into p1 from public.track_at(b, (h->>(k * 3))::int);
    select * into p0 from public.track_at(b, (h->>(k * 3 - 3))::int);
    select * into cp from public.track_at(c, (h->>(k * 3))::int);
    if sqrt((p1.x - p0.x) ^ 2 + (p1.y - p0.y) ^ 2) > 30 and sqrt((p1.x - cp.x) ^ 2 + (p1.y - cp.y) ^ 2) > 60 then
      return 'the cart never reached the ball';
    end if;
  end loop;
  return null;
end $$;
revoke all on function public.cart_problem(jsonb) from public;

-- post_score runs track_problem; make it run the cart check too. Only the last lines change from Dec 10.
create or replace function public.track_problem_v2(track jsonb, strokes int, played numeric, penalties int)
returns text language sql immutable set search_path = public as $$
  select coalesce(public.track_problem(track, strokes, played, penalties), public.cart_problem(track));
$$;
revoke all on function public.track_problem_v2(jsonb, int, numeric, int) from public;

create or replace function public.post_score(round uuid, name text, track jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare r public.rounds; problem text;
begin
  select * into r from public.rounds where id = post_score.round and finished_at is not null and not posted for update;
  if not found then raise exception 'unknown round'; end if;
  if r.day <> (now() at time zone 'America/New_York')::date then raise exception 'that hole is closed'; end if;
  problem := public.track_problem_v2(post_score.track, r.strokes, r.score - r.penalties, r.penalties);
  if problem is not null then
    update public.rounds set posted = true where id = r.id; -- a rejected round cannot be tried again
    raise warning 'round % not accepted: %', r.id, problem;
    return false;
  end if;
  insert into public.scores (day, name, score, strokes, penalties, device)
    values (r.day, btrim(post_score.name), r.score, r.strokes, r.penalties, r.device);
  update public.rounds set posted = true where id = r.id;
  return true;
end $$;
revoke all on function public.post_score(uuid, text, jsonb) from public;
grant execute on function public.post_score(uuid, text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
