"""The /deposits card's music: a seamless 32-second loop, synthesized from scratch (numpy + scipy, no samples).

Provenance: the in-house score of our oracle explainer film (imdusd-marketing marketing/oracles/score.py, the
same synth code): slow pads through D major (Dmaj9, Bm7, Gmaj7, A(add9)/C#, 8 s a chord) and a soft clock tick.
Two changes so it loops: the tick runs at 75 bpm instead of 72, so 32 s holds exactly 40 beats, and the film's
chapter bells and fades are left out. The piece is periodic after its first bar, so the loop is the window
[32 s, 64 s) of a 72-second render: its end flows into its start with no seam.

  python3 web/scripts/deposits-loop.py /tmp/deposits-loop.wav
  ffmpeg -y -i /tmp/deposits-loop.wav -ac 2 -c:a libmp3lame -b:a 80k web/src/deposits-loop.mp3
"""
import sys, wave
import numpy as np
from scipy.signal import lfilter

SR = 48000
LOOP = 32.0
TOTAL = 72.0
out = sys.argv[1]
n = int(TOTAL * SR)
t = np.arange(n) / SR
mix = np.zeros((n, 2))


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def lowpass(x, cut):
    a = np.exp(-2 * np.pi * cut / SR)
    return lfilter([1 - a], [1, -a], x)


CHORDS = [[50, 57, 62, 66, 69, 76], [47, 54, 62, 66, 69, 74], [43, 55, 59, 62, 66, 71], [49, 57, 61, 64, 69, 71]]
SPAN = 8.0
for k in range(int(np.ceil(TOTAL / SPAN)) + 1):
    t0 = k * SPAN - 1.0
    chord = CHORDS[k % 4]
    a0, a1 = max(0, int(t0 * SR)), min(n, int((t0 + SPAN + 2.5) * SR))
    if a1 <= a0:
        continue
    tt = t[a0:a1] - t0
    env = np.minimum(1, tt / 2.5) * np.minimum(1, np.maximum(0, (SPAN + 2.5 - tt) / 2.5))
    for j, m in enumerate(chord):
        f = hz(m)
        det = 1 + 0.0015 * (j % 3 - 1)
        v = np.sin(2 * np.pi * f * det * tt + j) + 0.25 * np.sin(2 * np.pi * 2 * f * tt + 2 * j)
        v *= 0.05 if m < 52 else 0.035
        pan = 0.3 + 0.4 * (j / (len(chord) - 1))
        mix[a0:a1, 0] += v * env * (1 - pan)
        mix[a0:a1, 1] += v * env * pan
mix[:, 0] = lowpass(mix[:, 0], 1800)
mix[:, 1] = lowpass(mix[:, 1], 1800)

BEAT = 60 / 75
rng = np.random.default_rng(7)
tick_len = int(0.05 * SR)
tt = np.arange(tick_len) / SR
noise = rng.standard_normal(tick_len)
hp = noise - lfilter([0.15], [1, -0.85], noise)
tick = (0.6 * np.sin(2 * np.pi * 2400 * tt) + 0.4 * hp) * np.exp(-tt / 0.008)
b = 0
while b * BEAT < TOTAL:
    s = int(round(b * BEAT * SR))
    lvl = 0.018 if b % 4 == 0 else 0.010
    e = min(n, s + tick_len)
    pan = 0.4 if b % 2 else 0.6
    mix[s:e, 0] += tick[: e - s] * lvl * (1 - pan) * 2
    mix[s:e, 1] += tick[: e - s] * lvl * pan * 2
    b += 1

loop = mix[int(LOOP * SR) : int(2 * LOOP * SR)]
loop *= 10 ** (-6 / 20) / np.max(np.abs(loop))
pcm = (loop * 32767).astype(np.int16)
with wave.open(out, "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
seam = np.max(np.abs(loop[0] - loop[-1]))
print(f"wrote {out}: {LOOP:.0f} s loop, peak -6 dBFS, seam step {seam:.5f}")
