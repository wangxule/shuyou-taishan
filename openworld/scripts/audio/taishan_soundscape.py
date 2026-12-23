#!/usr/bin/env python3
"""taishan_soundscape.py — render the 8 procedural ambience loops for Taishan.

Run from openworld/:  python scripts/audio/taishan_soundscape.py [--only <id>]
Outputs public/audio/ambience/<id>.mp3 + manifest.json.

Layers (selected/mixed at runtime by src/audio/soundscape.ts):
  wind      山风    32 s  pink-noise gusts + faint whistle
  birds     林鸟    30 s  varied FM chirps / trills / cuckoo, sparse + stereo
  insects   虫鸣    30 s  cricket pulse trains + cicada band
  stream    溪流    22 s  babbling stream (filtered noise + bubble pings)
  waterfall 飞瀑    22 s  broadband fall + low rumble + high hiss
  market    街市人声 30 s distant babble voices + clinks (no intelligible speech)
  temple    庙宇钟诵 30 s low drone + chant-like vowel pad + temple bell
  rain      雨      24 s  rain hiss + drops + low rumble

Everything is synthesised from noise/oscillators (numpy only); no third-party samples.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import sys
import time

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from synthlib import (  # noqa: E402
    SR, Mix, bell, choir, fft_filter, fold_loop, gong, hz, normalize, reverb,
    strings, tame_low_end, write_mp3,
)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(ROOT, "public", "audio", "ambience")


# ---------------------------------------------------------------------------
# shared texture helpers
# ---------------------------------------------------------------------------

def white(n, rng):
    return rng.standard_normal(n)


def band(x, low=None, high=None, order=2):
    return fft_filter(x, low=low, high=high, order=order)


def pink(n, rng, alpha=1.0):
    """1/f^alpha noise via FFT shaping (alpha 0=white, 1=pink, 2=brown)."""
    X = np.fft.rfft(rng.standard_normal(n))
    f = np.fft.rfftfreq(n, 1.0 / SR)
    f[0] = f[1] if len(f) > 1 else 1.0
    X /= f ** (alpha / 2.0)
    out = np.fft.irfft(X, n)
    return out / (np.std(out) + 1e-12)


def slow_env(n, rng, cutoff=0.18, power=1.0):
    """Slow 0..1 modulation envelope drawn from low-passed noise."""
    e = fft_filter(rng.standard_normal(n), low=cutoff, order=1)
    lo, hi = np.min(e), np.max(e)
    e = (e - lo) / (hi - lo + 1e-12)
    return e ** power


def loop_xfade(stereo, fade_s=2.0):
    """Equal-power crossfade of the final fade into the head -> loopable."""
    f = min(int(fade_s * SR), len(stereo) // 2)
    if f <= 0:
        return stereo
    out = stereo[:len(stereo) - f].copy()
    w = np.linspace(0.0, 1.0, f)[:, None]
    out[:f] = out[:f] * np.sin(w * math.pi / 2) + stereo[len(stereo) - f:] * np.cos(w * math.pi / 2)
    return out


def stereo_from(mono_fn, n, rng, spread=0.7):
    """Build a decorrelated stereo texture: common + independent components."""
    a = mono_fn(rng)
    b = mono_fn(rng)
    common = mono_fn(rng)
    L = spread * common + (1 - spread) * a
    R = spread * common + (1 - spread) * b
    return np.stack([L, R], axis=1)[:n]


def panned_mono(mono, n, at_s, rng, pan=0.0):
    """Place a mono event into (n,2) stereo at at_s seconds."""
    out = np.zeros((n, 2), dtype=np.float64)
    i0 = int(round(at_s * SR))
    if i0 >= n:
        return out
    m = min(len(mono), n - i0)
    gl = math.cos((pan + 1) * math.pi / 4)
    gr = math.sin((pan + 1) * math.pi / 4)
    out[i0:i0 + m, 0] = mono[:m] * gl
    out[i0:i0 + m, 1] = mono[:m] * gr
    return out


# ---------------------------------------------------------------------------
# 1. wind — 山风
# ---------------------------------------------------------------------------

def render_wind():
    dur = 32.0
    n = int(dur * SR)
    rng = np.random.default_rng(1001)
    t = np.arange(n) / SR

    def one(r):
        # body: pink noise, low-passed, slow gust envelope
        # audio-v3 去嗡: raise the body band low cut 90→170 Hz (sub rumble removed),
        # lean more on the airy band, soften the whistle.
        body = band(pink(n, r), low=900.0, high=170.0, order=2)
        gust = slow_env(n, r, cutoff=0.16, power=1.4)
        amp = 0.22 + 0.78 * gust
        # a breathy high air band
        air = band(white(n, r), low=3000.0, high=1500.0, order=1) * (0.4 + 0.6 * slow_env(n, r, 0.3)) * 0.32
        # a narrow whistling band that comes and goes
        whistle = band(white(n, r), low=700.0, high=420.0, order=3) * (slow_env(n, r, 0.09, 2.0) ** 2) * 0.32
        return body * amp + air + whistle

    mono = one(rng)
    mono2 = one(rng)
    mono3 = one(rng)
    L = 0.55 * mono + 0.45 * mono2
    R = 0.55 * mono + 0.45 * mono3
    st = np.stack([L, R], axis=1)
    # slow overall swell / fade in the far distance
    st *= (0.82 + 0.18 * slow_env(n, rng, 0.05, 1.0))[:, None]
    st = loop_xfade(st, 2.5)
    st = tame_low_end(st, highpass_hz=160.0, shelf_db=-6.0, shelf_hz=320.0)
    return normalize(st, target_rms=0.075, peak_cap=0.9)


# ---------------------------------------------------------------------------
# 2. birds — 林鸟
# ---------------------------------------------------------------------------

def _flute_chirp(f0, f1, dur, rng, harm=0.25, vib=0.0, vib_hz=24.0):
    m = int(dur * SR)
    t = np.arange(m) / SR
    u = t / max(dur, 1e-4)
    f = f0 + (f1 - f0) * (u ** 0.8)
    if vib:
        f = f * (1.0 + vib * np.sin(2 * np.pi * vib_hz * t))
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(ph) + harm * np.sin(2 * ph + 0.3) + 0.12 * harm * np.sin(3 * ph)
    env = np.sin(np.pi * np.clip(u, 0, 1)) ** 0.7
    return x * env


def _trill(f, reps, rng):
    out = []
    for i in range(reps):
        f_i = f * (1.0 + (rng.random() - 0.5) * 0.08)
        out.append(_flute_chirp(f_i, f_i * 1.25, 0.045, rng, vib=0.05, vib_hz=40))
        out.append(np.zeros(int(0.025 * SR)))
    return np.concatenate(out)


def _cuckoo(rng):
    a = _flute_chirp(520.0, 500.0, 0.18, rng, harm=0.15)
    gap = np.zeros(int(0.09 * SR))
    b = _flute_chirp(430.0, 420.0, 0.22, rng, harm=0.15)
    return np.concatenate([a, gap, b])


def _warbler(rng):
    m = int(0.34 * SR)
    t = np.arange(m) / SR
    f = 2600.0 + 900.0 * np.sin(2 * np.pi * 13.0 * t) * np.sin(np.pi * t / 0.34)
    ph = 2 * np.pi * np.cumsum(f) / SR
    env = np.sin(np.pi * np.clip(t / 0.34, 0, 1)) ** 0.6
    return (np.sin(ph) + 0.2 * np.sin(2 * ph)) * env


def render_birds():
    dur = 30.0
    n = int(dur * SR)
    rng = np.random.default_rng(2002)
    st = np.zeros((n, 2))

    def place(sig, t0, gain, pan):
        nonlocal st
        st += panned_mono(sig, n, t0, rng, pan) * gain

    # dawn-chorus style clusters: a handful of loud near birds, more distant answers
    clusters = [1.2, 4.8, 8.6, 13.4, 17.3, 21.8, 25.6]
    for ci, c0 in enumerate(clusters):
        k = 2 + (ci % 3)
        for j in range(k):
            t0 = min(dur - 0.8, c0 + rng.random() * 1.6)
            kind = rng.integers(0, 4)
            if kind == 0:
                sig = _flute_chirp(2200 + rng.random() * 800, 3300 + rng.random() * 1200, 0.09 + rng.random() * 0.05, rng)
            elif kind == 1:
                sig = _trill(2800 + rng.random() * 700, 3 + int(rng.integers(0, 3)), rng)
            elif kind == 2:
                sig = _warbler(rng)
            else:
                sig = _flute_chirp(1500 + rng.random() * 500, 1800 + rng.random() * 400, 0.22 + rng.random() * 0.1, rng, vib=0.02, vib_hz=18)
            place(sig, t0, 0.16 + rng.random() * 0.22, (rng.random() * 2 - 1) * 0.8)
    # distant cuckoos (two calls)
    place(_cuckoo(rng), 6.4, 0.1, -0.55)
    place(_cuckoo(rng), 19.2, 0.08, 0.6)
    # a few isolated far-away tweets
    for _ in range(9):
        t0 = rng.random() * (dur - 0.5)
        sig = _flute_chirp(3000 + rng.random() * 700, 4300 + rng.random() * 700, 0.06 + rng.random() * 0.04, rng)
        place(sig, t0, 0.05 + rng.random() * 0.06, (rng.random() * 2 - 1) * 0.9)

    # slight outdoor air so the silence between calls is not digital zero
    air = band(white(n, rng), low=1200.0, high=300.0, order=1) * 0.012
    st[:, 0] += air
    st[:, 1] += np.roll(air, 91) * 0.9
    # a soft forest slap
    st = reverb(st, wet=0.14, decay_s=1.6, seed=22)
    st = loop_xfade(st, 2.0)
    return normalize(st, target_rms=0.045, peak_cap=0.72)


# ---------------------------------------------------------------------------
# 3. insects — 虫鸣
# ---------------------------------------------------------------------------

def _cricket_chirp(f, rng):
    """3-4 pulses at ~30 Hz AM inside a short chirp."""
    dur = 0.12
    m = int(dur * SR)
    t = np.arange(m) / SR
    pulse = np.maximum(0.0, np.sin(2 * np.pi * 31.0 * t)) ** 2
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 0.5
    carrier = np.sin(2 * np.pi * f * t) + 0.15 * np.sin(2 * np.pi * f * 2 * t)
    return carrier * pulse * env


def render_insects():
    dur = 30.0
    n = int(dur * SR)
    rng = np.random.default_rng(3003)
    st = np.zeros((n, 2))

    # 6 crickets with different carriers / chirp periods / pan
    for i in range(6):
        f = 3600.0 + i * 220.0 + rng.random() * 200
        period = 0.65 + rng.random() * 0.8
        pan = (rng.random() * 2 - 1) * 0.85
        gain = 0.09 + rng.random() * 0.08
        t0 = rng.random() * period
        while t0 < dur - 0.2:
            sig = _cricket_chirp(f, rng)
            st += panned_mono(sig, n, t0, rng, pan) * gain
            t0 += period * (0.9 + rng.random() * 0.2)

    # 3 cicada swells: banded noise with ~78 Hz AM, slow fade in/out
    t = np.arange(n) / SR
    for i in range(3):
        f_lo = 4200.0 + i * 500
        nz = band(white(n, rng), low=f_lo + 2500.0, high=f_lo, order=2)
        am = 0.45 + 0.55 * np.abs(np.sin(2 * np.pi * (72.0 + i * 7.0) * t))
        cyc = np.clip(np.sin(np.pi * np.clip((t - (3 + i * 9)) / 7.5, 0, 1)), 0, 1) ** 1.5
        sig = nz * am * cyc * 0.1
        st[:, 0] += sig * (0.6 + 0.4 * (i % 2))
        st[:, 1] += sig * (0.5 + 0.4 * ((i + 1) % 2))

    # faint night air
    air = band(pink(n, rng), low=900.0, high=120.0, order=1) * 0.018
    st[:, 0] += air
    st[:, 1] += np.roll(air, 137) * 0.85
    st = loop_xfade(st, 1.5)
    return normalize(st, target_rms=0.05, peak_cap=0.72)


# ---------------------------------------------------------------------------
# 4. stream — 溪流;  5. waterfall — 飞瀑
# ---------------------------------------------------------------------------

def _bubble(f, dur, rng):
    m = int(dur * SR)
    t = np.arange(m) / SR
    # tiny rising "blip"
    ff = f * (1.0 + 0.5 * (t / max(dur, 1e-4)))
    ph = 2 * np.pi * np.cumsum(ff) / SR
    env = np.exp(-t / (dur * 0.35)) * np.minimum(t / 0.003, 1.0)
    return np.sin(ph) * env


def render_stream():
    dur = 22.0
    n = int(dur * SR)
    rng = np.random.default_rng(4004)

    def one(r):
        body = band(pink(n, r), low=3600.0, high=260.0, order=2)
        flow = 0.6 + 0.4 * slow_env(n, r, cutoff=1.6, power=1.0)
        high = band(white(n, r), low=5200.0, high=1800.0, order=2) * (0.3 + 0.7 * slow_env(n, r, 0.8)) * 0.25
        return body * flow + high

    L = one(rng)
    R = one(rng)
    st = np.stack([L, R], axis=1)
    st /= max(1e-9, np.std(st))
    st *= 0.07

    # bubble pings: high-pitched short blips; denser than a stream bed
    for _ in range(420):
        t0 = rng.random() * (dur - 0.15)
        f = 550.0 + rng.random() * 2100.0
        d = 0.012 + rng.random() * 0.035
        g = 0.015 + rng.random() * 0.04
        st += panned_mono(_bubble(f, d, rng), n, t0, rng, (rng.random() * 2 - 1) * 0.8) * g
    # a few lower gurgles
    for _ in range(60):
        t0 = rng.random() * (dur - 0.2)
        f = 180.0 + rng.random() * 260.0
        d = 0.05 + rng.random() * 0.08
        st += panned_mono(_bubble(f, d, rng), n, t0, rng, (rng.random() * 2 - 1) * 0.5) * (0.03 + rng.random() * 0.03)

    st = loop_xfade(st, 1.2)
    st = tame_low_end(st, highpass_hz=100.0, shelf_db=-4.0, shelf_hz=260.0)
    return normalize(st, target_rms=0.065, peak_cap=0.86)


def render_waterfall():
    dur = 22.0
    n = int(dur * SR)
    rng = np.random.default_rng(5005)
    t = np.arange(n) / SR

    def one(r):
        # audio-v3: cut the sub rumble (was <120 Hz = 42% of energy); keep the broad fall.
        low = band(pink(n, r), low=240.0, high=130.0, order=2) * 0.4
        mid = band(white(n, r), low=2400.0, high=240.0, order=2) * 0.58
        hiss = band(white(n, r), low=7500.0, high=2400.0, order=1) * 0.24
        turb = 0.78 + 0.22 * slow_env(n, r, cutoff=6.0, power=1.0)
        return (low + mid + hiss) * turb

    L = one(rng)
    R = one(rng)
    st = np.stack([L, R], axis=1)
    st = reverb(st, wet=0.1, decay_s=1.8, seed=55)
    st = loop_xfade(st, 1.8)
    st = tame_low_end(st, highpass_hz=100.0, shelf_db=-6.0, shelf_hz=240.0)
    return normalize(st, target_rms=0.09, peak_cap=0.9)


# ---------------------------------------------------------------------------
# 6. market — 街市人声 (distant, no intelligible words)
# ---------------------------------------------------------------------------

def render_market():
    dur = 30.0
    n = int(dur * SR)
    rng = np.random.default_rng(6006)
    t = np.arange(n) / SR
    st = np.zeros((n, 2))

    # babble voices: pitched saw/noise glottal sources, syllable-ish envelopes, formant band
    nvoices = 10
    for v in range(nvoices):
        f0 = 105.0 + rng.random() * 110.0
        drift = 1.0 + 0.02 * np.sin(2 * np.pi * (0.15 + rng.random() * 0.3) * t + rng.random() * 6)
        ph = 2 * np.pi * np.cumsum(f0 * drift) / SR + rng.random() * 6
        saw = 2.0 * ((ph / (2 * np.pi)) % 1.0) - 1.0
        # syllable envelope: low-passed noise, 4-5 Hz-ish, clipped to positive, plus pauses
        syl = fft_filter(rng.standard_normal(n), low=3.5 + rng.random() * 2.0, order=1)
        syl = np.maximum(0.0, syl / (np.std(syl) + 1e-12) - 0.15)
        syl = syl / (np.max(syl) + 1e-12)
        pause = (slow_env(n, rng, cutoff=0.22) > 0.3).astype(float)
        env = syl * (0.25 + 0.75 * pause)
        voiced = saw * env + 0.28 * env * fft_filter(rng.standard_normal(n), low=1800.0, high=280.0, order=1)
        # rough vocal formant shaping
        voice = band(voiced, low=2400.0 + rng.random() * 600.0, high=260.0 + rng.random() * 60.0, order=2)
        g = 0.05 + rng.random() * 0.05
        pan = (rng.random() * 2 - 1) * 0.85
        gl = math.cos((pan + 1) * math.pi / 4) * g
        gr = math.sin((pan + 1) * math.pi / 4) * g
        st[:, 0] += voice * gl
        st[:, 1] += voice * gr

    # low market bed / footsteps / bustle
    for ch in range(2):
        bed = band(pink(n, rng), low=900.0, high=150.0, order=2) * 0.07
        st[:, ch] += bed * (0.7 + 0.3 * slow_env(n, rng, 0.4))
    # occasional clinks & wooden knocks
    for _ in range(18):
        t0 = rng.random() * (dur - 0.3)
        f = 2300.0 + rng.random() * 2000.0
        m = int(0.09 * SR)
        tt = np.arange(m) / SR
        clink = np.sin(2 * np.pi * f * tt) * np.exp(-tt / 0.012)
        st += panned_mono(clink, n, t0, rng, (rng.random() * 2 - 1) * 0.8) * (0.03 + rng.random() * 0.03)
    for _ in range(10):
        t0 = rng.random() * (dur - 0.3)
        m = int(0.07 * SR)
        tt = np.arange(m) / SR
        knock = (np.sin(2 * np.pi * 180.0 * tt) + 0.5 * np.sin(2 * np.pi * 340.0 * tt)) * np.exp(-tt / 0.018)
        st += panned_mono(knock, n, t0, rng, (rng.random() * 2 - 1) * 0.6) * 0.07
    # a distant small bell (two rings)
    for t0 in (5.5, 17.3):
        b = bell(920.0, 1.8, decay=0.8, sr=SR)
        st += panned_mono(b, n, t0, rng, 0.25) * 0.05

    st = reverb(st, wet=0.16, decay_s=2.0, seed=66)
    st = loop_xfade(st, 2.0)
    st = tame_low_end(st, highpass_hz=110.0, shelf_db=-4.0, shelf_hz=240.0)
    return normalize(st, target_rms=0.055, peak_cap=0.82)


# ---------------------------------------------------------------------------
# 7. temple — 庙宇钟诵
# ---------------------------------------------------------------------------

def render_temple():
    """钟声 + 较高音区唱诵气垫（audio-v3: 去掉 D2/A2 low drone / low gong 的嗡嗡声）。"""
    dur = 30.0
    tail = 4.0
    mix = Mix(dur + tail)

    # audio-v3: no sustained low drone. Warm chant pad lives in the choir register
    # (D4/A4/D5) and is quieter; bells carry the temple identity.
    mix.add(choir(hz("D4"), dur + 0.5, vowel="oh", attack=2.5, release=2.5), 0.0, 0.18, -0.1)
    mix.add(choir(hz("A4"), dur + 0.5, vowel="oh", attack=3.0, release=2.5), 0.0, 0.11, 0.15)
    mix.add(choir(hz("D5"), dur + 0.5, vowel="oo", attack=3.2, release=2.5), 0.0, 0.05, 0.05)

    # temple bells + a small high chime; the master high-pass trims the 0.5× (73 Hz)
    # partial of the D3 bell that previously read as hum.
    mix.add(bell(hz("D3"), 7.0, decay=3.5), 1.2, 0.34, -0.1)
    mix.add(bell(hz("A3"), 5.0, decay=2.5), 1.2, 0.2, 0.25)
    mix.add(bell(hz("D3"), 7.0, decay=3.5), 15.0, 0.3, -0.1)
    mix.add(bell(hz("D4"), 2.4, decay=1.2), 22.4, 0.14, 0.3)

    # close room tone / incense air: soft airy band instead of low rumble
    for ch in range(2):
        nz = band(pink(mix.n, np.random.default_rng(7100 + ch)), low=2600.0, high=500.0, order=1) * 0.018
        if ch == 0:
            mix.L += nz
        else:
            mix.R += nz
    out = mix.stereo()
    out = reverb(out, wet=0.3, decay_s=4.0, seed=77)
    out = fold_loop(out, dur, tail)
    out = tame_low_end(out, highpass_hz=120.0, shelf_db=-6.0, shelf_hz=260.0)
    return normalize(out, target_rms=0.05, peak_cap=0.78)


# ---------------------------------------------------------------------------
# 8. rain — 雨
# ---------------------------------------------------------------------------

def render_rain():
    dur = 24.0
    n = int(dur * SR)
    rng = np.random.default_rng(8008)
    t = np.arange(n) / SR

    def one(r):
        hiss = band(white(n, r), low=6800.0, high=1100.0, order=1) * 0.6
        body = band(pink(n, r), low=1400.0, high=320.0, order=1) * 0.5
        # droplet-like grains: fast amplitude modulation
        grains = 0.6 + 0.4 * slow_env(n, r, cutoff=26.0, power=1.2)
        return (hiss + body) * grains

    L = one(rng)
    R = one(rng)
    st = np.stack([L, R], axis=1)
    st /= max(1e-9, np.std(st))
    st *= 0.07

    # scattered drops: tiny high-pitched ticks
    for _ in range(240):
        t0 = rng.random() * (dur - 0.1)
        f = 1800.0 + rng.random() * 3800.0
        m = int(0.03 * SR)
        tt = np.arange(m) / SR
        drop = np.sin(2 * np.pi * f * tt) * np.exp(-tt / 0.005)
        st += panned_mono(drop, n, t0, rng, (rng.random() * 2 - 1) * 0.9) * (0.008 + rng.random() * 0.015)
    # audio-v3: residual rain rumble cut way down + high-pass master.
    for ch in range(2):
        st[:, ch] += band(pink(n, rng), low=180.0, high=110.0, order=2) * 0.02

    st = loop_xfade(st, 1.5)
    st = tame_low_end(st, highpass_hz=130.0, shelf_db=-4.0, shelf_hz=280.0)
    return normalize(st, target_rms=0.07, peak_cap=0.82)


# ---------------------------------------------------------------------------
# manifest + CLI
# ---------------------------------------------------------------------------

LAYERS = [
    {"id": "wind", "title": "山风", "file": "wind", "loopSec": 32.0, "fn": render_wind,
     "blurb": "pink-noise mountain wind, slow gusts, faint whistle"},
    {"id": "birds", "title": "林鸟", "file": "birds", "loopSec": 30.0, "fn": render_birds,
     "blurb": "sparse dawn-chorus chirps, trills, warblers and distant cuckoos"},
    {"id": "insects", "title": "虫鸣", "file": "insects", "loopSec": 30.0, "fn": render_insects,
     "blurb": "cricket pulse trains and cicada swells (warm nights)"},
    {"id": "stream", "title": "溪流", "file": "stream", "loopSec": 22.0, "fn": render_stream,
     "blurb": "babbling brook: banded noise + bubble pings"},
    {"id": "waterfall", "title": "飞瀑", "file": "waterfall", "loopSec": 22.0, "fn": render_waterfall,
     "blurb": "broadband fall + moderate low body + high hiss (云步桥飞瀑; audio-v3 de-rumble)"},
    {"id": "market", "title": "街市人声", "file": "market", "loopSec": 30.0, "fn": render_market,
     "blurb": "distant babble, clinks and wooden knocks (no intelligible speech)"},
    {"id": "temple", "title": "庙宇钟诵", "file": "temple", "loopSec": 30.0, "fn": render_temple,
     "blurb": "chant-like vowel pad (D4/A4/D5, no low drone) and temple bells"},
    {"id": "rain", "title": "雨", "file": "rain", "loopSec": 24.0, "fn": render_rain,
     "blurb": "rain hiss, droplets and a light low body (weather layer; audio-v3 de-rumble)"},
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", action="append")
    args = ap.parse_args()
    os.makedirs(OUT_DIR, exist_ok=True)
    entries = []
    mpath = os.path.join(OUT_DIR, "manifest.json")
    existing = {}
    if os.path.exists(mpath):
        try:
            existing = {e["id"]: e for e in json.load(open(mpath, encoding="utf-8")).get("layers", [])}
        except Exception:
            existing = {}
    for L in LAYERS:
        if args.only and L["id"] not in args.only:
            if L["id"] in existing:
                entries.append(existing[L["id"]])
            continue
        t0 = time.time()
        st = L["fn"]()
        path = os.path.join(OUT_DIR, L["file"] + ".mp3")
        nbytes = write_mp3(path, st, kbps=192)
        sha = hashlib.sha256(open(path, "rb").read()).hexdigest()
        sec = round(len(st) / SR, 3)
        rms = round(float(np.sqrt(np.mean(st ** 2))), 4)
        entries.append({"id": L["id"], "title": L["title"], "file": f"audio/ambience/{L['file']}.mp3",
                        "loopSec": sec, "bytes": nbytes, "sha256": sha, "rms": rms, "blurb": L["blurb"]})
        print(f"[ambience] {L['id']}: {sec:.2f}s, {nbytes/1024:.0f} KB, rms {rms:.3f}, {time.time()-t0:.1f}s")
    payload = {"schemaVersion": "taishan-ambience-1",
               "audioRevision": "audio-v3",
               "description": "8 synthesised ambience loops for the Taishan route — scripts/audio/taishan_soundscape.py (numpy). audio-v3: low drone/rumble cleaned (temple no D2/A2 drone; wind/waterfall/rain/market high-passed; 192 kbps). No external samples.",
               "license": "original — generated for this project (no external samples)",
               "layers": entries}
    with open(mpath, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    print("wrote", mpath)


if __name__ == "__main__":
    main()
