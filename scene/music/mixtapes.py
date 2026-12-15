# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy==2.5.5", "scipy==1.18.1"]
# ///
"""Render five more original Six FM station mixtapes with uv run scene/music/mixtapes.py.

Every track is synthesized here. Artist names are fictional and no recordings are sampled.
"""

import json
import subprocess
from functools import lru_cache
from pathlib import Path

import numpy as np
from numpy import cos, exp, pi, sin
from scipy.signal import butter, fftconvolve, sosfilt

RATE = 44100
OUT = Path(__file__).resolve().parents[2] / "deck" / "radio"
TAU = 2 * pi
ALBUMS = {
    "mixtape": "Mixtape 96.7",
    "boombap": "Boom Bap 90.3",
    "dub": "Dub Harbour 98.1",
    "lounge": "Lakeshore Lounge 92.5",
    "club": "Club Lines 107.1",
}


def clock(seconds):
    return np.arange(round(seconds * RATE)) / RATE


def hz(midi):
    return 440 * 2 ** ((midi - 69) / 12)


def eq(data, freq, kind):
    return sosfilt(butter(2, freq, kind, fs=RATE, output="sos"), data, axis=0)


def noise(seed, length):
    return np.random.default_rng(seed).normal(size=length)


def shape(t, gate, attack, decay, release):
    return np.minimum(1, t / attack) * exp(-decay * t - np.maximum(0, t - gate) / release)


@lru_cache(maxsize=2048)
def voice(patch, midi, gate):
    t = clock(gate + 1.8)
    f = hz(midi)
    p = TAU * f * t
    if patch == "rhodes":
        index = 1.3 * exp(-2.2 * t) + 0.22
        body = sin(p + index * sin(p)) + 0.28 * sin(2 * p) * exp(-4.5 * t) + 0.07 * sin(3 * p) * exp(-9 * t)
        return body * shape(t, gate, 0.004, 0.75, 0.14)
    if patch == "pad":
        body = sum(sin(n * TAU * f * v * t) / n**1.3 for v in (0.994, 1.0, 1.006) for n in range(1, 7))
        return 0.7 * eq(body, 1500, "lowpass") * shape(t, gate, 0.3, 0.0, 0.5)
    if patch == "808":
        glide = f * (1 + 0.03 * exp(-40 * t))
        body = sin(TAU * np.cumsum(glide) / RATE)
        return np.tanh(1.6 * body) * shape(t, gate, 0.002, 1.3, 0.09)
    if patch == "pluck":
        body = sin(p) + 0.42 * sin(2 * p) * exp(-7 * t) + 0.14 * sin(3 * p) * exp(-14 * t)
        return body * shape(t, gate, 0.002, 3.4, 0.06)
    if patch == "nylon":
        body = sum(a * sin(n * p) * exp(-(1.1 + 1.6 * n) * t) for n, a in ((1, 1.0), (2, 0.55), (3, 0.25), (4, 0.1)))
        return body * shape(t, gate, 0.002, 0.0, 0.05)
    if patch == "organ":
        leslie = 1 + 0.12 * sin(TAU * 5.6 * t)
        body = sum(a * sin(n * p) for n, a in ((1, 0.55), (2, 0.45), (3, 0.22), (4, 0.16), (6, 0.07)))
        return body * leslie * shape(t, gate, 0.008, 0.0, 0.03)
    if patch == "skank":
        body = sum(sin(n * p) / n for n in (1, 3, 5, 7))
        return eq(body, 2100, "lowpass") * shape(t, gate, 0.002, 8.0, 0.03)
    if patch == "acid":
        cutoff = 260 + 2400 * exp(-6 * t)
        body = sum(sin(n * p) / n / np.sqrt(1 + (n * f / cutoff) ** 4) for n in range(1, 22))
        return np.tanh(1.7 * body) * shape(t, gate, 0.002, 2.6, 0.05)
    raise ValueError(patch)


@lru_cache(maxsize=None)
def kick(base, decay, sweep, length):
    t = clock(length)
    pitch = base + sweep * exp(-40 * t)
    body = np.tanh(1.9 * sin(TAU * np.cumsum(pitch) / RATE)) * exp(-decay * t)
    click = eq(noise(3, len(t)), 2600, "highpass") * exp(-280 * t)
    return body + 0.14 * click


@lru_cache(maxsize=None)
def snare(decay):
    t = clock(0.4)
    tone = sin(TAU * 188 * t + 0.6 * (1 - exp(-90 * t))) * exp(-24 * t)
    snap = eq(noise(5, len(t)), [1100, 7200], "bandpass") * exp(-decay * t)
    return 0.6 * tone + 0.9 * snap


@lru_cache(maxsize=None)
def clap():
    t = clock(0.3)
    bursts = sum(np.where(t >= s, exp(-170 * (t - s)), 0.0) for s in (0, 0.011, 0.022, 0.035))
    return eq(noise(9, len(t)), [900, 3200], "bandpass") * bursts * 1.6


@lru_cache(maxsize=None)
def hat(open_=False):
    t = clock(0.6 if open_ else 0.14)
    metal = sum(sin(TAU * f * t) for f in (5841, 7993, 10437, 13159))
    hiss = eq(noise(8 if open_ else 7, len(t)), 7300, "highpass")
    return (0.22 * metal + hiss) * exp(-(9 if open_ else 80) * t)


@lru_cache(maxsize=None)
def rim():
    t = clock(0.1)
    return (0.6 * sin(TAU * 1000 * t) + 0.5 * eq(noise(11, len(t)), [2400, 9000], "bandpass")) * exp(-110 * t)


@lru_cache(maxsize=None)
def shaker():
    t = clock(0.1)
    return eq(noise(12, len(t)), 5800, "highpass") * np.minimum(1, t / 0.004) * exp(-42 * t)


class Song:
    def __init__(self, bpm, bars):
        self.beat = 60 / bpm
        self.beats = bars * 4
        self.frames = round((self.beats * self.beat + 2.4) * RATE)
        self.buses = {name: np.zeros((self.frames, 2), np.float32) for name in ("drums", "keys", "bass", "lead", "dub")}
        self.kicks = []

    def hit(self, bus, beat, sample, level, pan=0.0):
        # beat positions are quarter notes from the top of the track.
        start = round(beat * self.beat * RATE)
        if start < 0 or start >= self.frames:
            return
        end = min(self.frames, start + len(sample))
        angle = (pan + 1) * pi / 4
        gain = level * np.array([cos(angle), sin(angle)])
        self.buses[bus][start:end] += sample[: end - start, None] * gain

    def duck(self, bus, depth, rate=6.0):
        # sidechain the bus under each kick so the pads breathe with the floor.
        length = round(0.5 * self.beat * RATE)
        t = np.arange(length) / RATE
        curve = 1 - depth * exp(-rate * t)
        gain = np.ones(self.frames)
        for beat in self.kicks:
            start = round(beat * self.beat * RATE)
            end = min(self.frames, start + length)
            if start < end:
                gain[start:end] = np.minimum(gain[start:end], curve[: end - start])
        self.buses[bus] *= gain[:, None].astype(np.float32)


def echo(signal, seconds, feedback, taps):
    spacing = round(seconds * RATE)
    response = np.zeros(spacing * taps + 1)
    for k in range(1, taps + 1):
        response[k * spacing] = feedback**k
    return np.stack([fftconvolve(signal[:, c], response)[: len(signal)] for c in (0, 1)], axis=1).astype(np.float32)


def room(signal, seconds, decay):
    t = clock(seconds)
    response = np.stack([noise(31 + c, len(t)) * exp(-decay * t) for c in (0, 1)], axis=1)
    response /= np.sqrt((response**2).sum(axis=0))
    return np.stack([fftconvolve(signal[:, c], response[:, c])[: len(signal)] for c in (0, 1)], axis=1).astype(np.float32)


def crackle(frames):
    rng = np.random.default_rng(frames)
    clicks = np.zeros((frames, 2))
    count = round(frames * 4 / RATE)
    for c in (0, 1):
        index = rng.integers(0, frames - 300, count)
        np.add.at(clicks[:, c], index, rng.uniform(0.02, 0.07, count) * rng.choice([-1, 1], count))
    hiss = eq(rng.normal(size=(frames, 2)), [700, 7000], "bandpass") * 0.0025
    return eq(clicks, 2500, "highpass") + hiss


def chord_at(spec, bar):
    return spec["chords"][bar % len(spec["chords"])], spec["roots"][bar % len(spec["roots"])]


def lead(song, spec, level=0.13, pan=0.28):
    loop = 4 * len(spec["chords"])
    for start in range(0, song.beats, loop):
        for beat, midi, length in spec["lead"]:
            at = start + beat
            if at < song.beats:
                sample = voice(spec["lead_patch"], midi, round(length * song.beat, 4))
                song.hit("lead", at, sample, level, pan)


def cloud(song, spec):
    beat = song.beat
    for bar in range(spec["bars"]):
        at = bar * 4
        chord, root = chord_at(spec, bar)
        for i, midi in enumerate(chord):
            song.hit("keys", at, voice("pad", midi, round(4 * beat, 4)), 0.07, (i - 1.5) / 3)
        for k, pos in enumerate((0, 1.5, 2.25, 3)):
            note = chord[(2 * k + bar) % len(chord)] + 12
            level = 0.07 if k == 3 else 0.09
            song.hit("keys", at + pos, voice("rhodes", note, round(0.8 * beat, 4)), level, (k - 1.5) / 3)
        song.hit("bass", at, voice("808", root, round(1.6 * beat, 4)), 0.62)
        song.hit("bass", at + 2.75, voice("808", root, round(0.4 * beat, 4)), 0.32)
        song.hit("drums", at + 2, clap(), 0.45)
        for step in range(8):
            song.hit("drums", at + step * 0.5, hat(), 0.055 if step % 2 else 0.035)
        if bar % 4 == 3:
            for k in range(4):
                song.hit("drums", at + 3 + k * 0.25, hat(), 0.035)
    lead(song, spec)


def boom(song, spec):
    beat = song.beat
    for bar in range(spec["bars"]):
        at = bar * 4
        chord, root = chord_at(spec, bar)
        for step in range(0, 16, 2):
            # swing the off-eighths so the hats lean like a sampled loop.
            pos = at + step / 4 + (0.12 if step % 4 == 2 else 0)
            song.hit("drums", pos, hat(), 0.05 + 0.02 * (step % 4 == 0))
        for step in (0, 7, 10) + ((14,) if bar % 4 == 3 else ()):
            song.hit("drums", at + step / 4, kick(42, 7, 90, 0.8), 0.9 if step == 0 else 0.7)
        for step in (4, 12):
            song.hit("drums", at + step / 4, snare(18), 0.75)
        if bar % 2:
            song.hit("drums", at + 15 / 4, snare(18), 0.15)
        for step in (3, 10):
            for i, midi in enumerate(chord):
                song.hit("keys", at + step / 4, voice("rhodes", midi + 12, round(0.9 * beat, 4)), 0.055, (i - 1.5) / 3)
        for step, offset, length in ((0, 0, 1.0), (6, 0, 0.5), (8, 7, 0.5), (11, 0, 0.8), (14, 5, 0.4)):
            song.hit("bass", at + step / 4, voice("pluck", root + offset, round(length * beat, 4)), 0.42)
    lead(song, spec)


def dub(song, spec):
    beat = song.beat
    for bar in range(spec["bars"]):
        at = bar * 4
        chord, root = chord_at(spec, bar)
        # one-drop: the kick and rim land on beat three.
        song.hit("drums", at + 2, kick(44, 9, 90, 0.6), 0.85)
        song.hit("drums", at + 2, rim(), 0.42)
        for k in range(8):
            song.hit("drums", at + k * 0.5 + 0.25, hat(), 0.03)
        for pos, offset, length in ((0, 0, 1.0), (1.5, 0, 0.5), (2.5, 7, 0.6), (3.25, 0, 0.4)):
            song.hit("bass", at + pos, voice("pluck", root + offset, round(length * beat, 4)), 0.5)
        for pos in (0.5, 1.5, 2.5, 3.5):
            for i, midi in enumerate(chord):
                song.hit("dub", at + pos, voice("skank", midi + 12, round(0.3 * beat, 4)), 0.06, -0.3 + 0.3 * i)
        for i, midi in enumerate(chord):
            song.hit("keys", at, voice("organ", midi, round(3 * beat, 4)), 0.035, (i - 1) / 3)
    lead(song, spec, level=0.1, pan=-0.2)


def bossa(song, spec):
    beat = song.beat
    clave = (0, 3, 6, 10, 12)
    arpeggio = (0, 1, 2, 1, 0, 2, 1, 2)
    for bar in range(spec["bars"]):
        at = bar * 4
        chord, root = chord_at(spec, bar)
        for step in clave:
            song.hit("drums", at + step / 4, rim(), 0.2)
        for step in (0, 8):
            song.hit("drums", at + step / 4, kick(50, 16, 60, 0.35), 0.3)
        for step in range(0, 16, 2):
            song.hit("drums", at + step / 4, shaker(), 0.05 + 0.02 * (step % 4 == 0))
        for pos, offset, length in ((0, 0, 1.2), (1.5, 7, 0.6), (2.5, 0, 0.8), (3.5, 5, 0.4)):
            song.hit("bass", at + pos, voice("pluck", root + offset, round(length * beat, 4)), 0.4)
        for k, index in enumerate(arpeggio):
            note = chord[index % len(chord)] + 12
            song.hit("keys", at + k * 0.5, voice("nylon", note, round(0.45 * beat, 4)), 0.075, 0.25 if k % 2 == 0 else -0.25)
        for pos in (0, 2.5):
            for i, midi in enumerate(chord):
                song.hit("keys", at + pos, voice("rhodes", midi + 12, round(1.5 * beat, 4)), 0.045, (i - 1.5) / 3)
    lead(song, spec)


def techno(song, spec):
    beat = song.beat
    pattern = spec["acid"]
    for bar in range(spec["bars"]):
        at = bar * 4
        chord, root = chord_at(spec, bar)
        for k in range(4):
            song.hit("drums", at + k, kick(46, 13, 120, 0.45), 0.95)
            song.kicks.append(at + k)
            song.hit("drums", at + k + 0.5, hat(), 0.09)
        for k in (1, 3):
            song.hit("drums", at + k, clap(), 0.36)
        for step, offset in enumerate(pattern):
            song.hit("bass", at + step * 0.25, voice("acid", root + 12 + offset, round(0.2 * beat, 4)), 0.2)
        for midi in chord:
            song.hit("keys", at, voice("pad", midi, round(4 * beat, 4)), 0.045)
        for k in range(4):
            for i, midi in enumerate(chord):
                song.hit("keys", at + k + 0.5, voice("organ", midi + 12, round(0.22 * beat, 4)), 0.03, (i - 1) / 3)
    song.duck("keys", 0.35)
    song.duck("bass", 0.45)
    lead(song, spec, level=0.07)


def finish(song, spec):
    buses = song.buses
    keys = buses["keys"]
    if spec.get("keys_lowpass"):
        keys = eq(keys, spec["keys_lowpass"], "lowpass")
    out = buses["drums"] + keys + buses["bass"] + buses["lead"] + buses["dub"]
    if spec.get("echo"):
        seconds, feedback, taps = spec["echo"]
        out += 0.6 * eq(echo(buses["dub"], seconds * song.beat, feedback, taps), 2800, "lowpass")
    if spec.get("room"):
        out += 0.22 * room(keys + buses["lead"] + buses["dub"], 2.4, 3.0)
    if spec.get("vinyl"):
        out += crackle(song.frames)
    out = eq(out, 28, "highpass")
    out = np.tanh(1.15 * out)
    fade = round(RATE * 2.3)
    out[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 1.4
    return out.astype("<f4").tobytes()


def encode(station, number, pcm, spec):
    command = [
        "ffmpeg",
        "-nostdin",
        "-y",
        "-hide_banner",
        "-f",
        "f32le",
        "-ar",
        str(RATE),
        "-ac",
        "2",
        "-i",
        "pipe:0",
        "-af",
    ]
    meter = "loudnorm=I=-15:TP=-2:LRA=10"
    stats = subprocess.run(
        command + [meter + ":print_format=json", "-f", "null", "-"],
        input=pcm,
        capture_output=True,
        check=True,
    ).stderr.decode()
    levels = json.loads(stats[stats.rindex("{") : stats.rindex("}") + 1])
    gain = min(-15 - float(levels["input_i"]), -2 - float(levels["input_tp"]))
    subprocess.run(
        command
        + [
            f"volume={gain}dB",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "128k",
            "-metadata",
            "artist=" + spec["artist"],
            "-metadata",
            "title=" + spec["title"],
            "-metadata",
            "album=" + ALBUMS[station],
            "-loglevel",
            "error",
            str(OUT / f"{station}-{number}.mp3"),
        ],
        input=pcm,
        check=True,
    )


ACID = (0, 0, 12, 0, 0, 3, 0, 7, 0, 0, 12, 0, 0, 10, 7, 0)
ACID_B = (0, 7, 0, 12, 0, 0, 10, 0, 0, 7, 0, 12, 3, 0, 0, 10)

TRACKS = [
    ("mixtape", 1, cloud, dict(
        title="Sunroof Tape", artist="Halo Motel", bpm=76, bars=32, room=True, lead_patch="rhodes",
        chords=[[53, 56, 60, 63, 67], [49, 53, 56, 60], [56, 60, 63, 67], [51, 56, 58, 61]],
        roots=[29, 25, 32, 27],
        lead=[(0, 68, 1.5), (2, 65, 1), (3, 63, 1), (4.5, 60, 1.5), (8, 67, 2), (10.5, 68, 1), (12, 70, 1.5), (14, 67, 1)],
    )),
    ("mixtape", 2, cloud, dict(
        title="Rearview Lullaby", artist="Pale Ferris", bpm=84, bars=36, room=True, lead_patch="rhodes",
        chords=[[55, 58, 62, 65, 69], [51, 55, 58, 62], [48, 51, 55, 58], [50, 57, 60, 65]],
        roots=[31, 27, 36, 38],
        lead=[(0, 74, 1.5), (2, 72, 1), (3, 70, 1), (4, 69, 2), (6.5, 67, 1.5), (8, 70, 2), (10.5, 72, 1.5), (12.5, 74, 1), (14, 70, 1.5)],
    )),
    ("boombap", 1, boom, dict(
        title="Dufferin Cypher", artist="Crate Ferry", bpm=90, bars=36, keys_lowpass=4200, vinyl=True, lead_patch="rhodes",
        chords=[[50, 53, 57, 60], [55, 59, 62, 65], [48, 52, 55, 59], [57, 61, 64, 67]],
        roots=[38, 43, 36, 45],
        lead=[(1, 74, 1), (2.5, 72, 0.5), (3, 69, 1), (5, 65, 1.5), (8, 62, 2), (10, 65, 1), (11.5, 69, 0.5), (12, 70, 1.5), (14.5, 67, 1)],
    )),
    ("boombap", 2, boom, dict(
        title="Rewind Mile", artist="Ossington Tape", bpm=94, bars=36, keys_lowpass=3600, vinyl=True, lead_patch="rhodes",
        chords=[[53, 56, 60, 63], [58, 62, 65, 68], [51, 55, 58, 62], [48, 52, 55, 58]],
        roots=[41, 34, 39, 36],
        lead=[(0, 65, 1.5), (2, 68, 1), (3, 70, 1), (5, 72, 2), (8, 70, 1), (9, 68, 1.5), (11, 65, 1), (12, 63, 2), (14.5, 60, 1)],
    )),
    ("dub", 1, dub, dict(
        title="Ferry Dub", artist="Harbour Selectors", bpm=72, bars=30, echo=(0.75, 0.55, 7), room=True, lead_patch="organ",
        chords=[[57, 60, 64], [62, 65, 69], [53, 57, 60], [52, 56, 59]],
        roots=[33, 38, 29, 40],
        lead=[(0, 69, 1), (1.5, 72, 0.5), (2, 74, 2), (5, 72, 1), (6, 69, 2), (9, 65, 1), (10.5, 67, 1.5), (12, 69, 2), (14.5, 72, 1)],
    )),
    ("dub", 2, dub, dict(
        title="Bathurst Riddim", artist="Lakeshore Dub Crew", bpm=68, bars=28, echo=(0.75, 0.5, 6), room=True, lead_patch="organ",
        chords=[[55, 58, 62], [60, 64, 67], [53, 57, 60], [62, 66, 69]],
        roots=[31, 36, 29, 38],
        lead=[(0, 67, 1.5), (2, 70, 1), (3, 74, 1), (4.5, 72, 1.5), (7, 70, 1), (8, 67, 2), (10.5, 65, 1.5), (12.5, 63, 1), (14, 67, 2)],
    )),
    ("lounge", 1, bossa, dict(
        title="Sunday Ferry Bossa", artist="The Harbourside Trio", bpm=118, bars=48, room=True, lead_patch="rhodes",
        chords=[[48, 52, 55, 59], [57, 61, 64, 67], [50, 53, 57, 60], [55, 59, 62, 65]],
        roots=[36, 45, 38, 31],
        lead=[(0, 72, 1.5), (2, 71, 1), (3, 69, 1), (4, 67, 2), (6.5, 72, 1.5), (8, 76, 1), (9, 74, 1.5), (11, 72, 1), (12, 71, 2), (14.5, 69, 1)],
    )),
    ("lounge", 2, bossa, dict(
        title="Canoe Slow", artist="Mavis Lantern", bpm=104, bars=42, room=True, lead_patch="rhodes",
        chords=[[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 58]],
        roots=[41, 40, 38, 36],
        lead=[(0, 77, 2), (2.5, 76, 1), (4, 74, 1.5), (6, 72, 2), (8.5, 69, 1), (10, 72, 1.5), (12, 74, 1.5), (14, 76, 2)],
    )),
    ("club", 1, techno, dict(
        title="Union Line Drive", artist="Roncesvalles Machine", bpm=126, bars=52, acid=ACID, lead_patch="rhodes",
        chords=[[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
        roots=[33, 29, 36, 31],
        lead=[(0, 76, 0.5), (0.5, 74, 0.5), (1, 72, 0.5), (2, 69, 1), (4, 71, 0.5), (4.5, 72, 0.5), (5, 74, 1), (8, 76, 0.5), (8.5, 79, 0.5), (9, 76, 1), (11, 72, 1), (12, 71, 0.5), (12.5, 69, 1.5)],
    )),
    ("club", 2, techno, dict(
        title="Blue Night Platform", artist="Gerrard Circuit", bpm=122, bars=50, acid=ACID_B, lead_patch="rhodes",
        chords=[[52, 55, 59], [48, 52, 55], [50, 54, 57], [47, 51, 54]],
        roots=[28, 36, 38, 35],
        lead=[(0, 71, 0.5), (1, 74, 0.5), (2, 76, 1), (3.5, 74, 0.5), (4, 71, 1), (6, 67, 0.5), (6.5, 71, 1.5), (8, 72, 0.5), (9, 76, 1), (11, 74, 1), (12.5, 71, 1.5)],
    )),
]


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for station, number, style, spec in TRACKS:
        song = Song(spec["bpm"], spec["bars"])
        style(song, spec)
        pcm = finish(song, spec)
        encode(station, number, pcm, spec)
        print(f"{station}-{number}: {spec['title']} ({song.frames / RATE:.1f}s)", flush=True)
