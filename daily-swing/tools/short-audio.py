#!/usr/bin/env python3
"""Sound and review copies for Daily Swing Shorts (see REPLAYS.md, "Sound for Shorts").

  music   An original arcade/chiptune track timed to one Short: it starts with the tee-off, builds as the leaders
          reach the green, hits a victory fanfare on the winning putt and drops to a lighter loop under the Top 5
          board. Every --seed (use the day) gives a new tune in the same style: soft rounded tones, no harsh highs.
  takes   Splits a voiceover recording into its spoken takes and writes what each one says (speech to text).
  mix     Lays chosen takes over the music at given times, ducks the music a little under the voice, and makes the
          final MP4.
  review  A small copy of a video (720x1280, under 9 MB) to upload to Gemini for review.

  python3 daily-swing/tools/short-audio.py music --len 32.1 --win 19.0 --phase 14.2 --seed 2026-12-07 --out music.wav
  python3 daily-swing/tools/short-audio.py takes --vo recording.m4a --model DIR --out takes.json
  python3 daily-swing/tools/short-audio.py mix --video short.mp4 --music music.wav --vo recording.m4a --clips clips.json --out final.mp4
  python3 daily-swing/tools/short-audio.py review --video final.mp4 --out review.mp4

Needs Python 3 with numpy, and ffmpeg. `takes` also needs sherpa-onnx and a Whisper model (see `takes --help`).
"""
import argparse, hashlib, json, os, re, subprocess, sys, tempfile, wave
from datetime import datetime
from zoneinfo import ZoneInfo

import numpy as np

SR = 44100
MAJOR = [0, 2, 4, 5, 7, 9, 11]
KEYS = {"A": -3, "Bb": -2, "C": 0, "Db": 1, "D": 2}  # near C, so the tune sits in the same warm register every day
# Chord roots as scale degrees (0 = I, 5 = vi), one chord a bar, looped. All bright, major-key, game-y loops.
PROGS = [[0, 5, 3, 4], [0, 4, 5, 3], [0, 3, 4, 3], [5, 3, 0, 4], [0, 2, 3, 4], [0, 5, 1, 4], [0, 3, 0, 4]]
OUTROS = [[0, 3, 0, 4], [3, 0, 4, 0], [0, 5, 3, 4], [0, 3, 5, 4], [3, 4, 0, 0]]
BUILDS = {1: [4], 2: [3, 4], 3: [1, 3, 4], 4: [5, 3, 1, 4]}  # always ends on V, which the fanfare resolves to I
# A bar is 16 sixteenths. Each rhythm is (start, length) in sixteenths.
RHYTHMS = [
    [(0, 4), (4, 4), (8, 2), (10, 2), (12, 4)],
    [(0, 2), (2, 2), (4, 2), (6, 2), (8, 4), (12, 4)],
    [(0, 3), (3, 3), (6, 2), (8, 4), (12, 4)],
    [(0, 4), (4, 2), (6, 2), (8, 2), (10, 2), (12, 2), (14, 2)],
    [(0, 6), (6, 2), (8, 4), (12, 4)],
    [(0, 2), (2, 2), (4, 4), (8, 4), (12, 4)],
    [(2, 2), (4, 2), (6, 2), (8, 4), (12, 2), (14, 2)],
    [(0, 3), (3, 3), (6, 3), (9, 3), (12, 4)],
]
ENDINGS = [[(0, 4), (4, 4), (8, 8)], [(0, 2), (2, 2), (4, 4), (8, 8)], [(0, 6), (6, 2), (8, 8)], [(0, 4), (4, 12)]]
BASSES = {"octave": [0, 12, 0, 12, 0, 12, 0, 12], "drive": [0, 0, 12, 0, 7, 0, 12, 7], "walk": [0, 0, 7, 7, 12, 12, 7, 7]}


def run(cmd, **kw):
    return subprocess.run(cmd, check=True, capture_output=True, text=True, **kw)


def duration(path):
    out = run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]).stdout
    return float(out.strip())


def loudnorm(src, dst, lufs, extra=(), mono=False):
    """Two-pass EBU R128 loudness normalisation with ffmpeg (linear gain, true peak -1.5 dB)."""
    base = f"loudnorm=I={lufs}:TP=-1.5:LRA=20"
    err = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", src, "-af", base + ":print_format=json", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    m = json.loads(err[err.rindex("{"):err.rindex("}") + 1])
    af = (f"{base}:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
          f":measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    run(["ffmpeg", "-y", "-v", "error", "-i", src, "-af", af, "-ar", str(SR), "-ac", "1" if mono else "2", *extra, dst])
    return float(m["input_i"])


# ───────────────────────── music ─────────────────────────

def fft_filter(x, lo=None, hi=None, order=2):
    """Smooth Butterworth-shaped high/low-pass in the frequency domain."""
    n = len(x)
    if n < 4:
        return x
    f = np.fft.rfftfreq(n, 1 / SR)
    g = np.ones_like(f)
    if hi:
        g /= np.sqrt(1 + (f / hi) ** (2 * order))
    if lo:
        g /= np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** (2 * order))
    return np.fft.irfft(np.fft.rfft(x) * g, n)


def osc(freq, n, kind, duty=0.5, bright=2500.0, vib=0.0):
    """Band-limited oscillator built from harmonics, gently rolled off above `bright` Hz so it never gets shrill."""
    t = np.arange(n) / SR
    f = np.full(n, float(freq))
    if vib:  # vibrato fades in on long notes, like a chip lead
        depth = vib * np.clip((t - 0.14) / 0.2, 0, 1)
        f = f * 2 ** (depth * np.sin(2 * np.pi * 5.6 * t) / 12)
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.zeros(n)
    for k in range(1, min(40, int((SR / 2 - 1000) // freq)) + 1):
        tilt = 1 / np.sqrt(1 + (k * freq / bright) ** 4)
        if kind == "pulse":
            a = 2 * np.sin(np.pi * k * duty) / (np.pi * k)
            if abs(a) > 1e-6:
                y += a * tilt * np.cos(k * ph)
        elif kind == "tri" and k % 2:
            y += (8 / np.pi ** 2) * (-1) ** ((k - 1) // 2) / k ** 2 * tilt * np.sin(k * ph)
    return y


def adsr(n, gate, a, d, s, r):
    t = np.arange(n) / SR
    e = np.where(t < a, t / a, s + (1 - s) * np.exp(-(t - a) / max(d, 1e-4)))
    rel = t > gate
    e[rel] *= np.exp(-(t[rel] - gate) / r)
    return e


INSTR = {  # mix of oscillators and envelope for each voice
    "lead": dict(parts=[("pulse", 0.5, 0.55), ("tri", 0, 0.75)], bright=1900, env=(0.006, 0.12, 0.62, 0.07), vib=0.22),
    "harm": dict(parts=[("pulse", 0.25, 0.5)], bright=1500, env=(0.004, 0.06, 0.35, 0.04), vib=0),
    "arp": dict(parts=[("tri", 0, 1.0), ("pulse", 0.5, 0.15)], bright=1800, env=(0.003, 0.09, 0.3, 0.05), vib=0),
    "bass": dict(parts=[("tri", 0, 0.8), ("pulse", 0.5, 0.35)], bright=900, env=(0.003, 0.05, 0.8, 0.03), vib=0),
}


def note(buf, instr, midi, start, gate, vel):
    p = INSTR[instr]
    a, d, s, r = p["env"]
    n = int((gate + 5 * r) * SR)
    i0 = int(start * SR)
    if i0 >= len(buf) or n <= 0:
        return
    n = min(n, len(buf) - i0)
    freq = 440 * 2 ** ((midi - 69) / 12)
    y = sum(w * osc(freq, n, kind, duty, p["bright"], p["vib"] if gate > 0.2 else 0) for kind, duty, w in p["parts"])
    buf[i0:i0 + n] += vel * y * adsr(n, gate, a, d, s, r)


def drum_kit(rng):
    def noise(sec):
        return rng.standard_normal(int(sec * SR))
    t = lambda sec: np.arange(int(sec * SR)) / SR
    tk = t(0.3)
    kick = np.sin(2 * np.pi * np.cumsum(48 + 120 * np.exp(-tk / 0.025)) / SR) * np.exp(-tk / 0.11)
    kick[: int(0.004 * SR)] += 0.3 * noise(0.004)
    ts = t(0.22)
    snare = fft_filter(noise(0.22), lo=350, hi=4200) * 0.55 * np.exp(-ts / 0.07) + np.sin(2 * np.pi * 185 * ts) * np.exp(-ts / 0.045)
    th = t(0.06)
    hat = fft_filter(noise(0.06), lo=5000, hi=8500) * np.exp(-th / 0.018)
    tc = t(1.4)
    crash = fft_filter(noise(1.4), lo=2500, hi=7000) * np.exp(-tc / 0.45)
    kit = {"kick": kick, "snare": snare, "hat": hat, "crash": crash}
    return {k: v / np.abs(v).max() for k, v in kit.items()}


def hit(buf, sample, start, vel):
    i0 = int(start * SR)
    if 0 <= i0 < len(buf):
        n = min(len(sample), len(buf) - i0)
        buf[i0:i0 + n] += vel * sample[:n]


def mstep(step, root):
    o, deg = divmod(step, 7)
    return root + 12 * o + MAJOR[deg]


def triad(deg):
    return [(deg + i) % 7 for i in (0, 2, 4)]


def pick(rng, prev, chord, strong, lo, hi, last=False):
    steps = np.arange(lo, hi + 1)
    w = []
    for s in steps:
        ct = (s % 7) in chord
        base = (3.0 if ct else 0.12) if strong else (1.0 if ct else 0.85)
        if last:
            base = 4.0 if s % 7 == chord[0] else (1.5 if ct else 0.02)
        base *= {0: 0.45, 1: 3.0, 2: 2.3, 3: 1.0, 4: 0.6}.get(abs(int(s) - prev), 0.12)
        w.append(base)
    w = np.array(w)
    return int(rng.choice(steps, p=w / w.sum()))


def bar_melody(rng, rhythm, chord, prev, lo, hi, ending=False):
    out = []
    for j, (st, ln) in enumerate(rhythm):
        strong = st in (0, 8) or ln >= 4
        p = pick(rng, prev, chord, strong, lo, hi, last=ending and j == len(rhythm) - 1)
        out.append((st, ln, p))
        prev = p
    return out, prev


def shift_bar(bar, delta, chord, lo, hi):
    """The same motif moved to another chord: shifted along the scale, strong notes nudged onto chord tones."""
    out = []
    for st, ln, p in bar:
        q = p + delta
        while q > hi:
            q -= 7
        while q < lo:
            q += 7
        if (st in (0, 8) or ln >= 4) and q % 7 not in chord:
            q = min((q - 1, q + 1), key=lambda v: (v % 7 not in chord, abs(v - p)))
        out.append((st, ln, max(lo, min(hi, q))))
    return out


def compose(len_s, win, phase, seed, bpm_target=None, key=None):
    rng = np.random.default_rng(int(hashlib.sha256(seed.encode()).hexdigest()[:16], 16))
    key = key or list(KEYS)[rng.integers(len(KEYS))]
    root = 60 + KEYS[key]
    bpm0 = bpm_target or float(rng.uniform(132, 146))
    # Put the winning putt exactly on a downbeat: whole bars from the start to the putt.
    bars_win = max(3, round(win * bpm0 / 240))
    bpm = 240 * bars_win / win
    if not 118 <= bpm <= 160:
        bars_win = max(3, round(win * 139 / 240))
        bpm = 240 * bars_win / win
    bar = 240 / bpm
    s16 = bar / 16
    total_bars = int(np.ceil(len_s / bar)) + 1
    n_build = int(np.clip(bars_win - int(phase / bar), 1, 4)) if phase else 2
    n_build = min(n_build, bars_win - 1)
    a_bars = bars_win - n_build
    prog = PROGS[rng.integers(len(PROGS))]
    outro = OUTROS[rng.integers(len(OUTROS))]
    chords = [prog[b % 4] for b in range(a_bars)] + BUILDS[n_build] + [0]
    chords += [outro[b % 4] for b in range(total_bars - len(chords))]
    bass_style = list(BASSES)[rng.integers(len(BASSES))]
    harm_style = ["stabs", "alberti"][rng.integers(2)]
    lo, hi = 4, 12  # lead range in scale steps above the key root: about G4 to A5 in C, warm rather than piercing

    buf = {k: np.zeros(int((len_s + 2) * SR)) for k in ("lead", "harm", "arp", "bass", "kick", "snare", "hat", "crash")}
    kit = drum_kit(rng)
    t_of = lambda b, st=0: b * bar + st * s16

    # Lead: 4-bar phrases of a 2-bar motif, the motif again on the next chords, and a settling last bar.
    rA, rB = RHYTHMS[rng.integers(len(RHYTHMS))], RHYTHMS[rng.integers(len(RHYTHMS))]
    prev = int(rng.choice([7, 9, 11]))
    motif = None
    for ph0 in range(0, a_bars, 4):
        cs = [triad(chords[b]) for b in range(ph0, min(ph0 + 4, a_bars))]
        if motif is None or (ph0 // 4) % 2 == 1:  # every other phrase answers with a new second bar
            m1, prev = bar_melody(rng, rA, cs[0], prev, lo, hi)
            m2, prev = bar_melody(rng, rB if motif is None else RHYTHMS[rng.integers(len(RHYTHMS))], cs[1 % len(cs)], prev, lo, hi)
            if motif is None:
                motif = (m1, m2)
        else:
            m1, m2 = motif
        bars = [m1, shift_bar(m2, 0, cs[1 % len(cs)], lo, hi)]
        if len(cs) > 2:
            bars.append(shift_bar(m1, chords[ph0 + 2] - chords[ph0], cs[2], lo, hi))
        if len(cs) > 3:
            end, prev = bar_melody(rng, ENDINGS[rng.integers(len(ENDINGS))], cs[3], bars[-1][-1][2], lo, hi, ending=True)
            bars.append(end)
        for i, bm in enumerate(bars):
            for st, ln, p in bm:
                note(buf["lead"], "lead", mstep(p, root), t_of(ph0 + i, st), ln * s16 * 0.92, 0.34)
        prev = bars[-1][-1][2]

    # Build: the chord climbing in quarter notes, then a run up the scale to the leading note, into the putt.
    for i in range(n_build):
        b = a_bars + i
        if i < n_build - 1:
            tones = [s for s in range(lo - 2, hi + 1) if s % 7 in triad(chords[b])][:4]
            for k, s in enumerate(tones):
                note(buf["lead"], "lead", mstep(s, root), t_of(b, 4 * k), 4 * s16 * 0.85, 0.30)
        else:
            for k in range(8):
                note(buf["lead"], "lead", mstep(k - 1, root), t_of(b, 2 * k), 2 * s16 * 0.85, 0.27 + 0.015 * k)

    # Fanfare on the winning putt: a quick rising arpeggio of the home chord, then a long high note.
    fb = bars_win
    for k, p in enumerate([7, 9, 11]):
        note(buf["lead"], "lead", mstep(p, root), t_of(fb, k), s16 * 0.95, 0.38)
    note(buf["lead"], "lead", mstep(14, root), t_of(fb, 3), 9 * s16, 0.42)
    note(buf["lead"], "lead", mstep(11, root), t_of(fb, 12), 2 * s16, 0.30)
    note(buf["lead"], "lead", mstep(14, root), t_of(fb, 14), 6 * s16, 0.34)
    for p in (0, 2, 4):
        note(buf["harm"], "harm", mstep(p + 7, root) - 12, t_of(fb), 12 * s16, 0.16)
    hit(buf["crash"], kit["crash"], t_of(fb), 0.5)

    # Outro under the Top 5 board: a light arpeggio and a few long lead notes, fading out.
    for b in range(fb + 1, total_bars):
        ch = triad(chords[b])
        arp = [mstep(s, root) for s in range(-3, 12) if s % 7 in ch][:6]
        arp = arp + arp[-2:0:-1]
        for k in range(16):
            note(buf["arp"], "arp", arp[k % len(arp)], t_of(b, k), s16 * 0.9, 0.17)
        if (b - fb) % 2 == 1:
            note(buf["lead"], "lead", mstep(min((s for s in range(9, 15) if s % 7 in ch), key=lambda s: abs(s - 11)), root),
                 t_of(b), 8 * s16, 0.2)

    # Harmony: offbeat chord stabs or a broken chord, under the main tune; quicker arpeggio in the build.
    for b in range(total_bars):
        if b == fb:
            continue
        ch = triad(chords[b])
        tones = sorted((mstep(s, root) - 12 + 12 * ((mstep(s, root) - 12) < 55)) for s in ch)
        if b < a_bars:
            if harm_style == "stabs":
                for st in (2, 6, 10, 14):
                    for m in tones:
                        note(buf["harm"], "harm", m, t_of(b, st), s16 * 0.8, 0.07)
            else:
                order = [tones[0], tones[2], tones[1], tones[2]]
                for k in range(8):
                    note(buf["harm"], "harm", order[k % 4], t_of(b, 2 * k), s16 * 1.6, 0.1)
        elif b < fb:
            for k in range(16):
                note(buf["arp"], "arp", (tones + [tones[0] + 12])[k % 4], t_of(b, k), s16 * 0.9, 0.12 + 0.02 * (b - a_bars))

    # Bass: eighth notes on the chord root (triangle with a little square so phones still hear it).
    for b in range(total_bars):
        r = mstep(chords[b], root) - 24
        r += 12 * (r < 36) - 12 * (r > 50)
        if b == fb:
            note(buf["bass"], "bass", r, t_of(b), 12 * s16, 0.42)
            continue
        pat = BASSES[bass_style] if b <= fb else [0, 0, 12, 0, 0, 0, 12, 0]
        for k, iv in enumerate(pat):
            if b > fb and k % 2:
                continue
            note(buf["bass"], "bass", r + iv, t_of(b, 2 * k), s16 * (1.7 if b < fb else 3.5), 0.38 if b < fb else 0.3)

    # Drums.
    for b in range(total_bars):
        if b == fb:
            hit(buf["kick"], kit["kick"], t_of(b), 0.9)
            hit(buf["kick"], kit["kick"], t_of(b, 12), 0.5)
            continue
        if b < a_bars:
            for st in (0, 8) + ((6,) if rng.random() < 0.5 else ()):
                hit(buf["kick"], kit["kick"], t_of(b, st), 0.8)
            for st in (4, 12):
                hit(buf["snare"], kit["snare"], t_of(b, st), 0.5)
            for st in range(0, 16, 2):
                hit(buf["hat"], kit["hat"], t_of(b, st), 0.12 if st % 4 else 0.18)
        elif b < fb:
            last = b == fb - 1
            for st in (0, 4, 8, 12):
                hit(buf["kick"], kit["kick"], t_of(b, st), 0.8)
            for st in (range(0, 16) if last else (4, 12)):
                hit(buf["snare"], kit["snare"], t_of(b, st), (0.25 + 0.45 * st / 15) if last else 0.5)
            for st in range(0, 16, 1 if not last else 2):
                hit(buf["hat"], kit["hat"], t_of(b, st), 0.1)
        else:
            hit(buf["kick"], kit["kick"], t_of(b), 0.55)
            hit(buf["kick"], kit["kick"], t_of(b, 8), 0.4)
            hit(buf["snare"], kit["snare"], t_of(b, 12), 0.22)
            for st in range(2, 16, 4):
                hit(buf["hat"], kit["hat"], t_of(b, st), 0.1)

    # Mix: levels and stereo placement, a soft echo on the lead, then gentle top end and a soft limiter.
    pans = {"lead": -0.08, "harm": 0.35, "arp": -0.3, "bass": 0, "kick": 0, "snare": 0.05, "hat": 0.3, "crash": 0.1}
    gains = {"lead": 0.8, "harm": 0.75, "arp": 0.7, "bass": 1.4, "kick": 0.55, "snare": 0.32, "hat": 0.13, "crash": 0.16}
    n = int(len_s * SR)
    L, R = np.zeros(len(buf["lead"])), np.zeros(len(buf["lead"]))
    for k, x in buf.items():
        th = (pans[k] + 1) * np.pi / 4
        L += gains[k] * np.cos(th) * x
        R += gains[k] * np.sin(th) * x
    dly = int(3 * s16 * SR)
    R[dly:] += 0.18 * buf["lead"][:-dly]
    L[2 * dly:] += 0.1 * buf["lead"][:-2 * dly]
    st = np.stack([L, R])[:, :n]
    st = np.stack([fft_filter(c, lo=30, hi=7000) for c in st])
    st /= np.abs(st).max() + 1e-9
    st = np.tanh(1.6 * st) / np.tanh(1.6)
    fade = min(1.6, len_s * 0.1)
    st[:, n - int(fade * SR):] *= np.linspace(1, 0, int(fade * SR)) ** 1.5
    st[:, : int(0.01 * SR)] *= np.linspace(0, 1, int(0.01 * SR))
    info = dict(key=key, bpm=round(bpm, 1), bar=round(bar, 3), progression=prog, outro=outro, bass=bass_style, harmony=harm_style,
                fanfare=round(t_of(fb), 3), build_from=round(t_of(a_bars), 3), board_loop_from=round(t_of(fb + 1), 3))
    return st, info


def write_wav(path, st):
    data = (np.clip(st.T, -1, 1) * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(st.shape[0])
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


def cmd_music(a):
    seed = a.seed or datetime.now(ZoneInfo("America/New_York")).strftime("%Y-%m-%d")
    phase = a.phase if a.phase is not None else max(0.0, a.win - 6)
    st, info = compose(a.len, a.win, phase, seed, a.bpm, a.key)
    with tempfile.TemporaryDirectory() as tmp:
        raw = os.path.join(tmp, "raw.wav")
        write_wav(raw, st)
        loudnorm(raw, a.out, a.lufs)
    info.update(seed=seed, length=a.len, out=a.out)
    print(json.dumps(info))


# ───────────────────────── voiceover ─────────────────────────

def speech_stretches(path, noise_db, min_silence):
    err = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af",
                          f"silencedetect=noise={noise_db}dB:d={min_silence}", "-f", "null", "-"], capture_output=True, text=True).stderr
    dur = duration(path)
    starts = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", err)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", err)]
    out, t = [], 0.0
    for s, e in zip(starts, ends + [dur] * (len(starts) - len(ends))):
        if s - t > 0.35:
            out.append((max(0.0, t - 0.12), s + 0.12))
        t = e
    if dur - t > 0.35:
        out.append((max(0.0, t - 0.12), dur))
    return out


def cmd_takes(a):
    try:
        import sherpa_onnx
    except ImportError:
        sys.exit("takes needs sherpa-onnx: pip install sherpa-onnx (see takes --help for the model)")
    md = a.model
    pick_file = lambda pat: next(os.path.join(md, f) for f in sorted(os.listdir(md)) if re.search(pat, f))
    rec = sherpa_onnx.OfflineRecognizer.from_whisper(encoder=pick_file(r"encoder\.int8\.onnx$"), decoder=pick_file(r"decoder\.int8\.onnx$"),
                                                     tokens=pick_file(r"tokens\.txt$"), language="en", task="transcribe", num_threads=os.cpu_count() or 2)
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", a.vo, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
    takes = []
    for i, (t0, t1) in enumerate(speech_stretches(a.vo, a.noise, a.gap)):
        texts = []
        for c0 in np.arange(t0, t1, 28.0):  # Whisper hears at most 30 s at a time
            s = rec.create_stream()
            s.accept_waveform(16000, x[int(c0 * 16000):int(min(t1, c0 + 28) * 16000)])
            rec.decode_stream(s)
            texts.append(s.result.text.strip())
        takes.append({"take": i + 1, "from": round(t0, 2), "to": round(t1, 2), "secs": round(t1 - t0, 2), "text": " ".join(texts)})
        print(f"{i + 1:2d}  {t0:7.2f}-{t1:7.2f}  ({t1 - t0:4.1f} s)  {takes[-1]['text']}")
    if a.out:
        with open(a.out, "w") as f:
            json.dump(takes, f, indent=1)


def cmd_mix(a):
    clips = json.load(open(a.clips))
    dur = duration(a.video)
    with tempfile.TemporaryDirectory() as tmp:
        # 1. The voice track: each chosen take cut from the recording, softened at the edges, placed at its time.
        parts, labels = [], []
        for i, c in enumerate(clips):
            ln = c["to"] - c["from"]
            parts.append(f"[s{i}]atrim=start={c['from']}:end={c['to']},asetpts=PTS-STARTPTS,"
                         f"afade=t=in:d=0.03,afade=t=out:st={max(0, ln - 0.08):.3f}:d=0.08,adelay={int(c['at'] * 1000)}:all=1[c{i}]")
            labels.append(f"[c{i}]")
            if c["at"] + ln > dur + 0.05:
                print(f"warning: take {i + 1} runs {c['at'] + ln - dur:.2f} s past the end of the video", file=sys.stderr)
        fc = (f"[0:a]aformat=sample_rates=48000:channel_layouts=mono,highpass=f=80,acompressor=threshold=0.1:ratio=2.5:attack=8:release=200,"
              f"asplit={len(clips)}" + "".join(f"[s{i}]" for i in range(len(clips))) + ";" + ";".join(parts) + ";" +
              "".join(labels) + f"amix=inputs={len(clips)}:normalize=0,apad=whole_dur={dur}[vo]")
        vo_raw, vo = os.path.join(tmp, "vo_raw.wav"), os.path.join(tmp, "vo.wav")
        run(["ffmpeg", "-y", "-v", "error", "-i", a.vo, "-filter_complex", fc, "-map", "[vo]", "-t", str(dur), vo_raw])
        loudnorm(vo_raw, vo, a.vo_lufs, mono=True)
        # 2. Music at its level next to the voice, ducked a little while Flynn talks; then the whole mix to -14 LUFS.
        music = os.path.join(tmp, "music.wav")
        loudnorm(a.music, music, a.vo_lufs + a.music_db)
        mixed, final = os.path.join(tmp, "mixed.wav"), os.path.join(tmp, "final.wav")
        # A small dip around 1 kHz in the music leaves room for the words without turning the music down.
        fc2 = (f"[1:a]aformat=channel_layouts=stereo,asplit[v1][v2];[0:a]equalizer=f=1000:t=o:w=1.5:g={-abs(a.pocket)}[m];"
               f"[m][v1]sidechaincompress=threshold={a.duck_threshold}:ratio={a.duck}:attack=20:release=350[md];"
               f"[md][v2]amix=inputs=2:normalize=0,alimiter=limit=0.9[out]")
        run(["ffmpeg", "-y", "-v", "error", "-i", music, "-i", vo, "-filter_complex", fc2, "-map", "[out]", "-t", str(dur), mixed])
        loudnorm(mixed, final, -14)
        run(["ffmpeg", "-y", "-v", "error", "-i", a.video, "-i", final, "-map", "0:v", "-map", "1:a", "-c:v", "copy",
             "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", a.out])
    print(f"Saved {a.out} ({dur:.1f} s, {len(clips)} takes)")


def cmd_review(a):
    dur = duration(a.video)
    kbps = int(min(2600, a.mb * 8192 / dur - 160))
    run(["ffmpeg", "-y", "-v", "error", "-i", a.video, "-vf", "scale=720:-2", "-r", "30", "-c:v", "libx264", "-preset", "medium",
         "-b:v", f"{kbps}k", "-maxrate", f"{int(kbps * 1.15)}k", "-bufsize", f"{kbps * 2}k", "-c:a", "aac", "-b:a", "128k",
         "-movflags", "+faststart", a.out])
    print(f"Saved {a.out} ({os.path.getsize(a.out) / 1e6:.1f} MB, {dur:.1f} s)")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    m = sub.add_parser("music", help="an original arcade track timed to a Short")
    m.add_argument("--len", type=float, required=True, help="video length in seconds (the recorder prints it)")
    m.add_argument("--win", type=float, required=True, help="when the winning putt drops, in video seconds")
    m.add_argument("--phase", type=float, help="when the others fade out (the build starts near here)")
    m.add_argument("--seed", help="any text; the same seed gives the same tune (default: today's New York date)")
    m.add_argument("--bpm", type=float, help="rough tempo (default: 132 to 146, adjusted so the fanfare lands on a beat)")
    m.add_argument("--key", choices=list(KEYS))
    m.add_argument("--lufs", type=float, default=-14, help="loudness of the track on its own (default -14)")
    m.add_argument("--out", required=True)
    t = sub.add_parser("takes", help="the spoken takes in a voiceover recording, with what each says",
                       description="Model: curl -LO https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/"
                                   "sherpa-onnx-whisper-small.en.tar.bz2 && tar xjf sherpa-onnx-whisper-small.en.tar.bz2, "
                                   "then --model sherpa-onnx-whisper-small.en (Hugging Face may be blocked; GitHub works).")
    t.add_argument("--vo", required=True, help="the recording (m4a, mp3, wav, or a video)")
    t.add_argument("--model", required=True, help="folder with the sherpa-onnx Whisper encoder, decoder and tokens")
    t.add_argument("--noise", type=float, default=-35, help="silence threshold in dB (default -35)")
    t.add_argument("--gap", type=float, default=0.6, help="a pause at least this long splits takes (default 0.6 s)")
    t.add_argument("--out", help="write the takes to this JSON file")
    x = sub.add_parser("mix", help="voiceover takes over the music, as the final MP4")
    x.add_argument("--video", required=True, help="the Short (its own sound is replaced)")
    x.add_argument("--music", required=True)
    x.add_argument("--vo", required=True, help="the voiceover recording")
    x.add_argument("--clips", required=True, help='JSON list of takes to use: [{"from": 3.1, "to": 8.4, "at": 0.3, "line": "..."}]')
    x.add_argument("--vo-lufs", type=float, default=-15, help="voice loudness (default -15)")
    x.add_argument("--music-db", type=float, default=-1, help="music loudness relative to the voice (default -1: about level)")
    x.add_argument("--duck", type=float, default=2, help="ducking ratio while talking (default 2: light)")
    x.add_argument("--duck-threshold", type=float, default=0.08)
    x.add_argument("--pocket", type=float, default=3, help="dB taken out of the music around 1 kHz, where the voice sits (default 3)")
    x.add_argument("--out", required=True)
    r = sub.add_parser("review", help="a small copy for Gemini (720 wide, under --mb MB)")
    r.add_argument("--video", required=True)
    r.add_argument("--mb", type=float, default=9)
    r.add_argument("--out", required=True)
    a = ap.parse_args()
    {"music": cmd_music, "takes": cmd_takes, "mix": cmd_mix, "review": cmd_review}[a.cmd](a)


if __name__ == "__main__":
    main()
