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

## Shorts mode (vertical video)

Add `&shorts` to a replay link: `daily-swing/?replay&shorts&date=2026-12-07`. It plays the day as a ~32 second 9:16 clip
for YouTube Shorts and TikTok. The ordinary viewer is unchanged without `&shorts`.

- **Frame:** 9:16 in the middle of the window. The header (Hole #, date, number of tries) sits at the top centre.
  Nothing is drawn in the bottom 30% or at the right-hand edge, where Shorts and TikTok put captions and buttons.
  The controls hide until you move the mouse or tap; **R** starts again, **space** pauses.
- **Story:** everyone tees off with no name tags. When the leaders get near the green, everyone outside the Top 3 fades
  out and the Top 3 get name plates. The Top 3 is each player's single best round (names match in any capitals).
  The winner has a gold plate with a crown, a gold ring and a bright trail, and a gold burst when their putt drops.
  2.5 seconds later a Top 3 board comes up and stays to the end. `&top=5` names a Top 5 instead (1 to 5); slow 4th
  and 5th players make the clip longer, since every named player's putt plays at real speed.
- **Speed:** real speed for the first ~4 seconds, for carts bunched up (above all on bridges and loops) and for the
  Top 3's putts; 2.5x to 4x for flights and open driving, chosen so the whole clip lands near the length asked for.
  `&len=40` asks for 40 seconds (15 to 90). The time readout shows the current speed.
- `&shorts=wide` does the same in the full window (16:9), for a highlight cut on stream.

## Recording a video

`tools/record-replay.cjs` records a day to an MP4 with the page itself, frame by frame, on a local server. It needs
Node, Playwright (with Chromium) and ffmpeg. The passcode comes from the `REPLAY_CODE` environment variable (or give
`--rows file.json` with the rounds); it never goes in the repository.

```sh
REPLAY_CODE=... node daily-swing/tools/record-replay.cjs --date 2026-12-07 --format shorts --out shorts.mp4   # 1080x1920, 60 fps
REPLAY_CODE=... node daily-swing/tools/record-replay.cjs --date 2026-12-07 --format stream --out stream.mp4   # 1920x1080, 30 fps, real speed
```

Other options: `--len 32`, `--fps 30`, `--speed 2` (stream), `--workers 4`, and `--stills 2,10,20` to save a few
pictures to check a cut before rendering the whole thing. A 32 second Short takes roughly 15 to 25 minutes on 4 cores.

## Sound for Shorts

`tools/short-audio.py` (Python 3 with numpy, and ffmpeg) does the sound for a Short:

```sh
# The recorder prints the length and the moments, e.g. "32.1 s" and "others fade at 14.2 s, winning putt at 19.0 s".
python3 daily-swing/tools/short-audio.py music --len 32.1 --win 19.0 --phase 14.2 --seed 2026-12-07 --out music.wav
python3 daily-swing/tools/short-audio.py takes --vo recording.m4a --model sherpa-onnx-whisper-small.en --out takes.json
python3 daily-swing/tools/short-audio.py mix --video shorts.mp4 --music music.wav --vo recording.m4a --clips clips.json --out final.mp4
python3 daily-swing/tools/short-audio.py review --video final.mp4 --out review.mp4
```

- **music** writes an original arcade/chiptune track for that Short: soft, rounded tones (no harsh highs), about
  132 to 146 BPM, a build as the leaders reach the green, a victory fanfare exactly on the winning putt and a lighter
  loop under the Top board that fades out at the end. Each `--seed` gives a new tune in the same style, so use the day.
  It comes out at -14 LUFS, loud enough to post as it is.
- **takes** splits a voiceover recording at its pauses and writes what each take says, with its start and end, using
  Whisper through sherpa-onnx (`pip install sherpa-onnx`; the model is on the sherpa-onnx GitHub releases page under
  `asr-models`, see `takes --help`). It also works on a finished MP4, to check every line can still be heard.
- **mix** cuts the chosen takes out of the recording and places them: `clips.json` is a list like
  `[{"from": 32.7, "to": 36.9, "at": 15.2, "line": "And Bubbleboy takes first place"}]` (seconds in the recording,
  and where the take starts in the video). The voice goes to -15 LUFS, the music sits about level with it with light
  ducking and a small dip around 1 kHz, and the whole mix ends at -14 LUFS. `--music-db`, `--duck` and `--pocket` change
  the balance.
- **review** makes a 720-wide copy under 9 MB, small enough to upload to Gemini for a review.
