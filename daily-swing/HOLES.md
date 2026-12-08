# Hole types and set pieces

From `TYPES_FROM` in `game.js` (2026-12-05) each day's hole is one of six types, with a few putt-putt style set pieces on it.
Holes before that date are made exactly as before, so their leaderboards and replays still line up.
`TYPES_FROM` must always be a day that has not started yet when this goes live: move it later if it ships after that date.

## Hole types

The days go through all six types in a shuffled order, so each type comes up once every six days, and never two days running.

| Type | What it is |
| --- | --- |
| Classic | The first design: a gentle S-curve, par 4. |
| Dogleg | Straight out, then a sharp bend left or right round a wood. A bunker waits through the bend. |
| Lake carry | The fairway bends round a lake. Go the long way, or carry the water. Sometimes a long wooden bridge takes the cart straight across. |
| Island green | The green stands in a lake. A wooden bridge leads out to it. |
| Split fairway | Two routes: a wide one that is longer, and a narrow one with pot bunkers that is shorter. Water or a landmark sits between them. |
| Long and windy | Par 5, straight, with the wind blowing from the green. |

## Set pieces

- **Loop-the-loop**: on some holes a creek runs right across, and the only way over for the cart is a loop-the-loop. Drive onto the
  orange track, lined up with it, and the loop takes over and spits you out with a burst of speed. It works in both directions.
  From `LOOP_FIX_FROM` in `game.js` (2026-12-08, and on every practice hole) the track runs straight down the fairway, square
  across the creek, level with the banks like a bridge, standing on legs under the track only; a cart heading for either end
  is eased onto the line. Earlier days keep their old, angled loop so their replays still match. Only the loop changes:
  the room kept clear for it is still worked out from the old angle, so the rest of every hole is exactly as before.
- **Booster pads**: drive over one the way its arrows point for a burst of speed.
- **Tower**: stands in the way. Balls bounce off it, and drop off its roof.
- **Windmill**: its sails turn with the clock and swat balls back. A ball can roll in the front door and out the back.
- **Castle**: walls right across the fairway with a gate through the middle. The cart drives through the gate.
- **Tunnel**: a hill across the fairway with a tunnel through it. A ball that rolls in always rolls out the other end.

## Trying them out

Add these to the game's link to try a type, pieces or weather. A round on such a link is practice and never reaches the leaderboard.

- `?type=` one of `classic`, `dogleg`, `cape`, `island`, `split`, `long`
- `?pieces=` any of `loop`, `tunnel`, `windmill`, `tower`, `castle`, `boost`, separated by commas
- `?weather=` one of `sunny`, `golden`, `windy`, `rain`, `mist`
- `&date=2026-12-20` shows the hole for that day

For example: `daily-swing/?type=island&pieces=windmill,tower`.
