#!/usr/bin/env python3
"""taishan_music.py — compose + render the six original Taishan route themes.

Run from openworld/:  python scripts/audio/taishan_music.py [--only <id>]
Outputs public/audio/music/<id>.mp3 + public/audio/music/manifest.json.

Design (see docs/plans/PANORAMA-AUDIO.md §3):
  daimiao  《岱庙晨钟》   72 BPM  D 羽   16 bars  temple bell / guqin / low strings
  hongmen  《红门朝圣》   96 BPM  G 宫   24 bars  dizi + plucked arps + light drums
  shandao  《林泉问道》   84 BPM  G 宫   24 bars  flute + harp + airy strings
  yunti    《云梯天险》  100 BPM  D 羽   24 bars  taiko / low-string ostinato / brass
  tiandao  《天街云阙》   76 BPM  F 宫   20 bars  chimes / harp / choir
  riguan   《旭日东升》   84 BPM  D 宫   24 bars  full climax: brass + choir + timpani

Each track is an original composition (no samples, no third-party audio); the
interval 1-2-3-5-3 (D-E-F#-A-F# / D-F-G-A-F) acts as the shared Taishan motif.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import time

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from synthlib import (  # noqa: E402
    SR, Mix, add_arp, add_bass, add_pad, bell, brass, choir, chord_root, cymbal,
    flute, fold_loop, gong, hz, midi, normalize, parse_seq, pluck, reverb,
    shaker, strings, taiko, tame_low_end, timpani, woodblock, write_mp3,
)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(ROOT, "public", "audio", "music")
TAIL_SEC = 4.5


# ---------------------------------------------------------------------------
# shared helpers
# ---------------------------------------------------------------------------

def melody(mix, text, start, beat, voice=flute, gain=0.3, pan=0.05,
           transpose=0, gate=0.97, **kw):
    t = start
    for note, beats in parse_seq(text):
        d = max(0.12, beats * beat * gate)
        if note is not None:
            mix.add(voice(hz(midi(note) + transpose), d, **kw), t, gain, pan)
        t += beats * beat
    return t


def taiko_bar(mix, t0, beat, pattern, *, gain=0.3, pan=-0.05, freq=62.0):
    """pattern: [(beatPos, weight), ...] within one 4/4 bar."""
    for pos, w in pattern:
        mix.add(taiko(freq, 0.7), t0 + pos * beat, gain * w, pan)


def shaker_bar(mix, t0, beat, step=0.5, *, gain=0.3, accents=None):
    n = int(round(4.0 / step))
    for i in range(n):
        w = 1.0 if (accents is None or i % accents == 0) else 0.55
        mix.add(shaker(0.09), t0 + i * step * beat, gain * w, 0.25 if i % 2 else -0.25)


def wood_bar(mix, t0, beat, positions=(1.0, 3.0), *, gain=0.35):
    for p in positions:
        mix.add(woodblock(1100.0), t0 + p * beat, gain, 0.2)


def glock_arp(mix, chords, start, beat, bars, *, steps=(0, 2, 1, 2), octave=2,
              step_beats=1.0, gain=0.12, pan=0.15):
    """Soft bell/glockenspiel arpeggio."""
    add_arp(mix, chords, start, beat, bars, list(steps), voice=bell, gain=gain,
            octave=octave, step_beats=step_beats, pan=pan, gate=0.9,
            voice_kwargs={"decay": 0.9})


def finish(mix, loop_sec, *, wet=0.26, decay=3.2, target_rms=0.1, seed=42):
    out = mix.stereo()
    out = reverb(out, wet=wet, decay_s=decay, seed=seed)
    out = fold_loop(out, loop_sec, TAIL_SEC)
    out = normalize(out, target_rms=target_rms)
    # audio-v3 去嗡: zero-phase high-pass + low shelf trims the sustained sub-bass
    # and low-string drone (D2/A2); melody band is untouched.
    out = tame_low_end(out, highpass_hz=78.0, shelf_db=-8.0, shelf_hz=220.0)
    return normalize(out, target_rms=target_rms)


# ---------------------------------------------------------------------------
# 1. daimiao — 岱庙晨钟 (D 羽 pentatonic, 72 BPM, 16 bars = 53.333 s)
# ---------------------------------------------------------------------------

def render_daimiao():
    bpm = 72.0
    beat = 60.0 / bpm
    bars = 16
    loop_sec = bars * 4 * beat
    chords = ["Dm", "Dm", "F", "C", "Dm", "Bb", "F", "C",
              "F", "C", "Dm", "F", "Dm", "F", "F", "Dm"]
    mix = Mix(loop_sec + TAIL_SEC)
    bar = 4 * beat

    # opening temple bell + deep gong
    mix.add(bell(hz("D3"), 6.5, decay=3.2), 0.0, 0.46, -0.12)
    mix.add(bell(hz("A3"), 5.0, decay=2.4), 0.0, 0.2, 0.25)
    mix.add(gong(55.0, 7.0), 0.0, 0.26, 0.0)
    mix.add(bell(hz("D3"), 6.0, decay=3.0), 8 * bar, 0.34, -0.12)

    # low drone (D2 + A2) under everything
    # audio-v3: low drone strongly reduced (was D2 0.16 + A2 0.10 → continuous hum).
    mix.add(strings(hz("D2"), loop_sec + 1.0, attack=2.0, release=2.0, cutoff=420.0, voices=2), 0.0, 0.05, -0.2)
    mix.add(strings(hz("A2"), loop_sec + 1.0, attack=2.5, release=2.0, cutoff=500.0, voices=2), 0.0, 0.03, 0.2)

    # strings pad + soft choir on the second half
    add_pad(mix, chords, 0.0, beat, bars, voice=strings, gain=0.17, octave=0,
            voice_kwargs={"attack": 0.7, "release": 1.0, "cutoff": 1250.0})
    add_pad(mix, chords[8:], 8 * bar, beat, 8, voice=choir, gain=0.13, octave=0,
            voice_kwargs={"vowel": "oh", "attack": 0.8, "release": 1.2})

    # guqin-style sparse arpeggio (eighth notes, gentle)
    add_arp(mix, chords, 0.0, beat, bars, [0, 1, 2, 1, 2, 1, 0, 1], voice=pluck,
            gain=0.15, octave=1, step_beats=0.5, pan=0.2,
            voice_kwargs={"bright": 0.55, "decay": 1.9})

    # lead melody — bamboo flute, A section
    melody_a = """
        A4:1 D5:1.5 C5:.5 A4:1 | G4:1 A4:1 F4:2 | D4:1 F4:1 A4:1.5 G4:.5 | A4:2 r:2 |
        C5:1 D5:1 F5:1.5 D5:.5 | C5:1 A4:1 G4:2 | F4:1 G4:1 A4:1 C5:1 | A4:2 r:2
    """
    melody_b = """
        F5:1.5 D5:.5 C5:1 A4:1 | G4:1 A4:1 C5:2 | D5:1.5 C5:.5 A4:1 G4:1 | F4:1 G4:1 A4:2 |
        F5:1 D5:1 C5:1.5 D5:.5 | C5:1 A4:1 G4:2 | F4:1 A4:1 G4:1 F4:1 | D4:3 r:1
    """
    melody(mix, melody_a, 0.0, beat, voice=flute, gain=0.42, pan=0.06, vibrato=0.0035)
    melody(mix, melody_b, 8 * bar, beat, voice=flute, gain=0.44, pan=0.06, vibrato=0.0035)
    # guqin doubles the theme an octave down in the B section
    melody(mix, melody_b, 8 * bar, beat, voice=pluck, gain=0.2, pan=-0.2, transpose=-12,
           gate=0.9, **{"bright": 0.45, "decay": 1.7})
    # faint glockenspiel answers in the second half
    for t in [8 * bar + 2 * bar, 8 * bar + 4 * bar, 8 * bar + 6 * bar]:
        mix.add(bell(hz("A5"), 1.8, decay=0.9), t, 0.07, 0.35)

    # soft grounded drum + distant bell
    for b in range(0, bars, 2):
        mix.add(taiko(54.0, 0.8), b * bar, 0.2 if b >= 8 else 0.14, 0.0)
    for b in [4, 12]:
        mix.add(timpani(hz("D2"), 1.8), b * bar, 0.14, 0.0)

    return finish(mix, loop_sec, wet=0.34, decay=3.8, target_rms=0.098, seed=101)


# ---------------------------------------------------------------------------
# 2. hongmen — 红门朝圣 (G 宫 pentatonic, 96 BPM, 24 bars = 60.0 s)
# ---------------------------------------------------------------------------

def render_hongmen():
    bpm = 96.0
    beat = 60.0 / bpm
    bars = 24
    loop_sec = bars * 4 * beat
    chords = ["G", "D", "Em", "C", "G", "D", "C", "D"] * 3
    mix = Mix(loop_sec + TAIL_SEC)
    bar = 4 * beat

    add_pad(mix, chords, 0.0, beat, bars, voice=strings, gain=0.17, octave=0,
            voice_kwargs={"attack": 0.3, "release": 0.45, "cutoff": 1550.0})
    add_pad(mix, chords[16:], 16 * bar, beat, 8, voice=choir, gain=0.1, octave=0,
            voice_kwargs={"vowel": "ah", "attack": 0.5, "release": 0.7})

    # bright plucked ostinato (guzheng / pipa feel)
    add_arp(mix, chords, 0.0, beat, bars, [0, 1, 2, 3, 2, 1, 2, 3], voice=pluck,
            gain=0.21, octave=2, step_beats=0.5, pan=0.24,
            voice_kwargs={"bright": 0.78, "decay": 0.95})
    # off-beat high answer pluck
    add_arp(mix, chords, 0.0, beat, bars, [4, 3, 4, 5], voice=pluck,
            gain=0.1, octave=2, step_beats=1.0, pan=-0.3,
            voice_kwargs={"bright": 0.85, "decay": 0.7})

    melody_a = """
        D5:1 E5:1 D5:1 B4:1 | A4:1 B4:1 D5:2 | E5:1 D5:1 B4:1 D5:1 | A4:1 G4:1 A4:2 |
        B4:1 D5:1 E5:1 D5:1 | B4:1 A4:1 G4:2 | A4:1 B4:1 D5:1 E5:1 | D5:2 r:2
    """
    melody_a2 = """
        D5:1 E5:1 G5:1 E5:1 | D5:1 B4:1 A4:2 | B4:1 D5:1 E5:1 D5:1 | B4:1 A4:1 G4:2 |
        E5:1 D5:1 B4:1 D5:1 | E5:1 G5:1 E5:2 | D5:1 B4:1 A4:1 B4:1 | G4:3 r:1
    """
    melody_b = """
        G5:1.5 E5:.5 D5:1 B4:1 | E5:1 D5:1 B4:2 | D5:1 E5:1 G5:1 E5:1 | D5:1 B4:1 A4:2 |
        B4:1 D5:1 E5:1 G5:1 | E5:1 D5:1 B4:2 | A4:1 B4:1 D5:1 E5:1 | D5:2 r:2
    """
    for sec, txt in enumerate([melody_a, melody_a2, melody_b]):
        melody(mix, txt, sec * 8 * bar, beat, voice=flute, gain=0.4, pan=0.05, vibrato=0.004)
        # plucked doublings on the phrase starts for a brighter, festive attack
        melody(mix, txt, sec * 8 * bar, beat, voice=pluck, gain=0.11, pan=-0.18, transpose=12,
               gate=0.7, **{"bright": 0.8, "decay": 0.8})

    add_bass(mix, chords, 0.0, beat, bars, gain=0.28, octave=0, pattern=[0.0, 2.0])

    # percussion: dancing taiko + woodblock + shaker in the bridge
    for b in range(bars):
        t0 = b * bar
        taiko_bar(mix, t0, beat, [(0.0, 0.8), (1.5, 0.45), (2.0, 0.65), (3.5, 0.35)], gain=0.24)
        wood_bar(mix, t0, beat, (1.0, 3.0), gain=0.3)
        if b >= 16:
            shaker_bar(mix, t0, beat, 0.5, gain=0.34, accents=2)
    for b in (7, 15, 23):  # tiny fill into the next 8-bar phrase
        for k, w in enumerate((0.3, 0.5, 0.7, 0.9)):
            mix.add(taiko(86.0, 0.4), b * bar + (3.0 + k * 0.25) * beat, 0.18 * w, 0.1)
    mix.add(cymbal(2.2), 16 * bar, 0.3, 0.1)
    mix.add(bell(hz("G4"), 2.6, decay=1.3), 0.0, 0.12, -0.2)

    return finish(mix, loop_sec, wet=0.2, decay=2.6, target_rms=0.108, seed=202)


# ---------------------------------------------------------------------------
# 3. shandao — 林泉问道 (G 宫, 84 BPM, 24 bars = 68.571 s)
# ---------------------------------------------------------------------------

def render_shandao():
    bpm = 84.0
    beat = 60.0 / bpm
    bars = 24
    loop_sec = bars * 4 * beat
    a = ["G", "Em", "C", "D", "G", "Bm", "C", "D"]
    bsec = ["C", "G", "G", "D", "Em", "Em", "C", "D"]
    chords = a + bsec + a
    mix = Mix(loop_sec + TAIL_SEC)
    bar = 4 * beat

    add_pad(mix, chords, 0.0, beat, bars, voice=strings, gain=0.15, octave=0,
            voice_kwargs={"attack": 0.6, "release": 0.8, "cutoff": 1300.0})
    add_pad(mix, chords[8:16], 8 * bar, beat, 8, voice=choir, gain=0.08, octave=0,
            voice_kwargs={"vowel": "oo", "attack": 0.9, "release": 1.0})

    # flowing harp/guzheng arps (8th notes) and a lighter upper echo
    add_arp(mix, chords, 0.0, beat, bars, [0, 1, 2, 1, 2, 1, 0, 1], voice=pluck,
            gain=0.17, octave=1, step_beats=0.5, pan=0.24,
            voice_kwargs={"bright": 0.62, "decay": 1.5})
    add_arp(mix, chords, 0.0, beat, bars, [3, 2, 3], voice=pluck, gain=0.08,
            octave=2, step_beats=1.5, pan=-0.28,
            voice_kwargs={"bright": 0.7, "decay": 1.1})

    melody_a = """
        B4:1 D5:1 E5:1.5 D5:.5 | B4:1 A4:1 G4:2 | A4:1 B4:1 D5:1 B4:1 | A4:1 G4:1 E4:2 |
        G4:1 A4:1 B4:1 D5:1 | E5:1 D5:1 B4:2 | A4:1 B4:1 D5:1 E5:1 | D5:3 r:1
    """
    melody_b = """
        E5:1.5 D5:.5 B4:1 A4:1 | B4:1 D5:1 E5:2 | D5:1 E5:1 G5:1 E5:1 | D5:1 B4:1 A4:2 |
        B4:1 D5:1 E5:1 D5:1 | B4:1 A4:1 G4:2 | A4:1 B4:1 D5:1 E5:1 | D5:2 r:2
    """
    melody_a2 = """
        B4:1 D5:1 E5:1.5 D5:.5 | B4:1 A4:1 G4:2 | A4:1 B4:1 D5:1 B4:1 | A4:1 G4:1 E4:2 |
        G4:1 A4:1 B4:1 D5:1 | E5:1 G5:1 E5:2 | D5:1 B4:1 A4:1 B4:1 | G4:3 r:1
    """
    melody(mix, melody_a, 0.0, beat, voice=flute, gain=0.42, pan=0.05, vibrato=0.0036)
    melody(mix, melody_b, 8 * bar, beat, voice=flute, gain=0.42, pan=0.05, vibrato=0.0038)
    melody(mix, melody_a2, 16 * bar, beat, voice=flute, gain=0.44, pan=0.05, vibrato=0.0038)
    # plucked lower echo in the B section
    melody(mix, melody_b, 8 * bar, beat, voice=pluck, gain=0.13, pan=-0.22, transpose=-12,
           gate=0.85, **{"bright": 0.5, "decay": 1.5})

    add_bass(mix, chords, 0.0, beat, bars, gain=0.25, octave=0, pattern=[0.0, 2.0])
    # soft frame drums + a little shaker from the bridge onward
    for b in range(bars):
        t0 = b * bar
        if b >= 8:
            taiko_bar(mix, t0, beat, [(0.0, 0.6), (2.5, 0.4)], gain=0.18, freq=56.0)
        if b >= 16:
            shaker_bar(mix, t0, beat, 0.5, gain=0.3, accents=2)
    for b in (0, 8, 16):
        mix.add(bell(hz("G4"), 3.2, decay=1.6), b * bar, 0.16, -0.25)
    for b in (4, 12, 20):
        mix.add(timpani(hz("G2"), 1.5), b * bar, 0.12, 0.0)

    return finish(mix, loop_sec, wet=0.29, decay=3.4, target_rms=0.096, seed=303)


# ---------------------------------------------------------------------------
# 4. yunti — 云梯天险 (D 羽, 100 BPM, 24 bars = 57.6 s)
# ---------------------------------------------------------------------------

def render_yunti():
    bpm = 100.0
    beat = 60.0 / bpm
    bars = 24
    loop_sec = bars * 4 * beat
    a = ["Dm", "Bb", "F", "C", "Dm", "Bb", "F", "Dm"]
    bsec = ["F", "C", "Dm", "F", "F", "C", "Dm", "Dm"]
    c = ["Dm", "Dm", "F", "C", "Bb", "F", "Dm", "Dm"]
    chords = a + bsec + c
    mix = Mix(loop_sec + TAIL_SEC)
    bar = 4 * beat

    # low string ostinato (eighth notes, root/fifth pedal)
    for b in range(bars):
        root = chord_root(chords[b])
        r = midi(root) - 12
        fifth = r + 7
        pat = [r, r, fifth, r, r, fifth, r, fifth]
        for k, m in enumerate(pat):
            x = strings(hz(m), 0.27, attack=0.012, release=0.08, cutoff=850.0, detune=0.002, voices=2)
            mix.add(x, b * bar + k * 0.5 * beat, 0.26, -0.22 if k % 2 == 0 else -0.08)

    # brass chords for the second and third sections
    add_pad(mix, chords, 0.0, beat, bars, voice=strings, gain=0.14, octave=0,
            voice_kwargs={"attack": 0.25, "release": 0.3, "cutoff": 1500.0})
    add_pad(mix, chords[8:], 8 * bar, beat, 16, voice=brass, gain=0.16, octave=0,
            voice_kwargs={"cutoff": 1400.0, "attack": 0.1, "release": 0.15})
    add_pad(mix, c, 16 * bar, beat, 8, voice=choir, gain=0.12, octave=0,
            voice_kwargs={"vowel": "ah", "attack": 0.4, "release": 0.5})

    melody_a = """
        D4:1 A4:1.5 G4:.5 F4:1 | D4:1 F4:1 G4:1.5 A4:.5 | C5:1 A4:1 G4:1 F4:1 | G4:2 A4:1 C5:1 |
        D5:1.5 C5:.5 A4:1 G4:1 | F4:1 G4:1 A4:2 | C5:1 A4:1 G4:1 F4:1 | D4:2 r:2
    """
    melody_b = """
        A4:1 C5:1 D5:1.5 C5:.5 | A4:1 G4:1 F4:2 | G4:1 A4:1 C5:1 D5:1 | C5:1 A4:1 G4:2 |
        A4:1 C5:1 D5:1 F5:1 | D5:1 C5:1 A4:2 | C5:1 D5:1 C5:1 A4:1 | D4:2 r:2
    """
    melody_c = """
        D5:1.5 F5:.5 D5:1 C5:1 | A4:1 C5:1 D5:2 | F5:1.5 D5:.5 C5:1 A4:1 | G4:1 A4:1 C5:2 |
        D5:1 F5:1 G5:1.5 F5:.5 | D5:1 C5:1 A4:2 | C5:1 D5:1 F5:1 D5:1 | D4:3 r:1
    """
    melody(mix, melody_a, 0.0, beat, voice=flute, gain=0.3, pan=0.05, vibrato=0.004)
    melody(mix, melody_a, 0.0, beat, voice=brass, gain=0.19, pan=-0.08, transpose=-12)
    melody(mix, melody_b, 8 * bar, beat, voice=brass, gain=0.29, pan=-0.05)
    melody(mix, melody_b, 8 * bar, beat, voice=flute, gain=0.17, pan=0.1, transpose=12, vibrato=0.004)
    melody(mix, melody_c, 16 * bar, beat, voice=brass, gain=0.34, pan=-0.05)
    melody(mix, melody_c, 16 * bar, beat, voice=flute, gain=0.23, pan=0.1, vibrato=0.004)

    add_bass(mix, chords, 0.0, beat, bars, gain=0.2, octave=0, pattern=[0.0, 2.0])

    # taiko: urgent 4/4 gallop, bigger in C, fills at phrase ends
    for b in range(bars):
        t0 = b * bar
        if b < 8:
            pat = [(0.0, 0.75), (1.5, 0.35), (2.0, 0.55), (3.0, 0.35)]
            g = 0.26
        elif b < 16:
            pat = [(0.0, 0.9), (1.0, 0.35), (1.5, 0.5), (2.0, 0.75), (3.0, 0.45), (3.5, 0.35)]
            g = 0.3
        else:
            pat = [(0.0, 1.0), (1.0, 0.45), (1.5, 0.55), (2.0, 0.85), (2.5, 0.4), (3.0, 0.6), (3.5, 0.5)]
            g = 0.34
        taiko_bar(mix, t0, beat, pat, gain=g, freq=58.0)
        if b % 4 == 3:  # 16th-note fill into the next 4-bar phrase
            for k in range(4):
                mix.add(taiko(84.0, 0.45), t0 + (3.0 + k * 0.25) * beat, 0.18 + 0.04 * k, 0.08)
        if b % 2 == 0:
            mix.add(timpani(hz(chord_root(chords[b])) * 0.5, 1.3), t0, 0.16, 0.0)
    for b in (0, 8, 16):
        mix.add(cymbal(2.8), b * bar, 0.3, 0.15)
    mix.add(gong(52.0, 6.0), 16 * bar, 0.22, 0.0)
    for b in (0, 8, 16):
        mix.add(bell(hz("D4"), 3.8, decay=2.0), b * bar, 0.17, -0.15)

    return finish(mix, loop_sec, wet=0.2, decay=2.6, target_rms=0.12, seed=404)


# ---------------------------------------------------------------------------
# 5. tiandao — 天街云阙 (F 宫, 76 BPM, 20 bars = 63.158 s)
# ---------------------------------------------------------------------------

def render_tiandao():
    bpm = 76.0
    beat = 60.0 / bpm
    bars = 20
    loop_sec = bars * 4 * beat
    a = ["F", "C", "Dm", "Bb", "F", "C", "Bb", "C"]
    bsec = ["Dm", "Bb", "F", "C", "Dm", "Bb", "C", "C"]
    a2 = ["F", "C", "Bb", "F"]
    chords = a + bsec + a2
    mix = Mix(loop_sec + TAIL_SEC)
    bar = 4 * beat

    add_pad(mix, chords, 0.0, beat, bars, voice=strings, gain=0.15, octave=0,
            voice_kwargs={"attack": 0.55, "release": 0.8, "cutoff": 1450.0})
    add_pad(mix, chords, 0.0, beat, bars, voice=choir, gain=0.1, octave=0,
            voice_kwargs={"vowel": "oo", "attack": 0.7, "release": 0.9})
    # airy high pad (two octaves up, very quiet)
    add_pad(mix, chords, 0.0, beat, bars, voice=strings, gain=0.05, octave=1,
            voice_kwargs={"attack": 1.0, "release": 1.2, "cutoff": 2400.0})

    add_arp(mix, chords, 0.0, beat, bars, [0, 1, 2, 1, 2, 1, 2, 3], voice=pluck,
            gain=0.15, octave=1, step_beats=0.5, pan=0.24,
            voice_kwargs={"bright": 0.65, "decay": 1.4})
    glock_arp(mix, chords, 0.0, beat, bars, steps=(0, 2, 1, 2, 3, 2, 1, 2), octave=2,
              step_beats=0.5, gain=0.1, pan=0.3)

    melody_a = """
        C5:1 A4:1 C5:1 D5:1 | C5:1 A4:1 G4:2 | A4:1 C5:1 D5:1 F5:1 | D5:1 C5:1 A4:2 |
        C5:1 A4:1 C5:1 D5:1 | F5:1 D5:1 C5:2 | A4:1 C5:1 D5:1 C5:1 | A4:2 G4:2
    """
    melody_b = """
        D5:1.5 C5:.5 A4:1 G4:1 | F4:1 G4:1 A4:2 | C5:1 D5:1 F5:1 D5:1 | C5:1 A4:1 G4:2 |
        A4:1 C5:1 D5:1 F5:1 | D5:1 C5:1 A4:2 | C5:1 D5:1 C5:1 A4:1 | G4:2 r:2
    """
    melody_a2 = """
        C5:1 A4:1 C5:1 D5:1 | F5:1 D5:1 C5:2 | A4:1 C5:1 D5:1 C5:1 | F4:3 r:1
    """
    melody(mix, melody_a, 0.0, beat, voice=flute, gain=0.42, pan=0.05, vibrato=0.0042)
    melody(mix, melody_b, 8 * bar, beat, voice=flute, gain=0.42, pan=0.05, vibrato=0.0042)
    melody(mix, melody_a2, 16 * bar, beat, voice=flute, gain=0.44, pan=0.05, vibrato=0.0042)
    # warm string counter-melody in the B section (octave lower)
    melody(mix, melody_b, 8 * bar, beat, voice=strings, gain=0.13, pan=-0.2, transpose=-12,
           gate=0.95, **{"attack": 0.12, "release": 0.2, "cutoff": 1200.0})

    add_bass(mix, chords, 0.0, beat, bars, gain=0.22, octave=0, pattern=[0.0, 2.0])
    for b in range(bars):
        t0 = b * bar
        if b >= 8:
            taiko_bar(mix, t0, beat, [(0.0, 0.5), (2.0, 0.35)], gain=0.15, freq=54.0)
            shaker_bar(mix, t0, beat, 0.5, gain=0.22, accents=2)
    for b in (0, 8, 16):
        mix.add(bell(hz("F4"), 3.4, decay=1.8), b * bar, 0.16, -0.2)
    mix.add(cymbal(2.4), 8 * bar, 0.22, 0.1)

    return finish(mix, loop_sec, wet=0.32, decay=3.6, target_rms=0.096, seed=505)


# ---------------------------------------------------------------------------
# 6. riguan — 旭日东升 (D 宫, 84 BPM, 24 bars = 68.571 s)
# ---------------------------------------------------------------------------

def render_riguan():
    bpm = 84.0
    beat = 60.0 / bpm
    bars = 24
    loop_sec = bars * 4 * beat
    a = ["D", "Bm", "G", "A", "D", "Bm", "A", "D"]
    bsec = ["G", "A", "F#m", "Bm", "G", "A", "D", "D"]
    c = ["D", "Bm", "G", "A", "D", "Bm", "G", "A"]
    chords = a + bsec + c
    mix = Mix(loop_sec + TAIL_SEC)
    bar = 4 * beat

    add_pad(mix, chords, 0.0, beat, bars, voice=strings, gain=0.17, octave=0,
            voice_kwargs={"attack": 0.5, "release": 0.7, "cutoff": 1700.0})
    add_pad(mix, chords[8:], 8 * bar, beat, 16, voice=choir, gain=0.14, octave=0,
            voice_kwargs={"vowel": "ah", "attack": 0.5, "release": 0.7})
    add_pad(mix, chords[16:], 16 * bar, beat, 8, voice=brass, gain=0.16, octave=0,
            voice_kwargs={"cutoff": 1500.0, "attack": 0.12, "release": 0.2})

    add_arp(mix, chords, 0.0, beat, bars, [0, 1, 2, 3, 2, 1, 2, 3], voice=pluck,
            gain=0.16, octave=1, step_beats=0.5, pan=0.24,
            voice_kwargs={"bright": 0.68, "decay": 1.2})
    glock_arp(mix, chords, 8 * bar, beat, 16, steps=(0, 2, 1, 2), octave=2, step_beats=1.0,
              gain=0.09, pan=0.3)

    melody_a = """
        D4:1 E4:1 F#4:1 A4:1 | B4:1 A4:1 F#4:2 | E4:1 F#4:1 A4:1 B4:1 | A4:1 F#4:1 E4:1 A4:1 |
        D4:1 E4:1 F#4:1 A4:1 | B4:1 D5:1 A4:2 | B4:1 A4:1 F#4:1 E4:1 | D4:2 r:2
    """
    melody_b = """
        A4:1 B4:1 D5:1.5 B4:.5 | A4:1 F#4:1 E4:2 | F#4:1 A4:1 B4:1 D5:1 | E5:1 D5:1 B4:2 |
        A4:1 B4:1 D5:1 E5:1 | F#5:1 E5:1 D5:2 | B4:1 A4:1 F#4:1 E4:1 | D5:2 r:2
    """
    melody_c = """
        A4:1.5 B4:.5 D5:1 E5:1 | F#5:1 E5:1 D5:2 | B4:1 D5:1 E5:1 F#5:1 | E5:1 D5:1 B4:2 |
        A4:1 B4:1 D5:1 E5:1 | F#5:1 A5:1 E5:2 | F#5:1 E5:1 D5:1 B4:1 | A4:3 r:1
    """
    # A: solo flute (sunrise begins softly)
    melody(mix, melody_a, 0.0, beat, voice=flute, gain=0.44, pan=0.05, vibrato=0.004)
    # B: strings take the tune, flute echoes an octave up
    melody(mix, melody_b, 8 * bar, beat, voice=strings, gain=0.28, pan=-0.05,
           gate=0.96, **{"attack": 0.1, "release": 0.2, "cutoff": 1800.0})
    melody(mix, melody_b, 8 * bar, beat, voice=flute, gain=0.32, pan=0.1, vibrato=0.004)
    # C: full climax — brass + flute + strings octave
    melody(mix, melody_c, 16 * bar, beat, voice=brass, gain=0.36, pan=-0.05)
    melody(mix, melody_c, 16 * bar, beat, voice=flute, gain=0.28, pan=0.1, vibrato=0.0045)
    melody(mix, melody_c, 16 * bar, beat, voice=strings, gain=0.2, pan=0.22, transpose=12,
           gate=0.95, **{"attack": 0.08, "release": 0.18, "cutoff": 2200.0})

    add_bass(mix, chords, 0.0, beat, bars, gain=0.25, octave=0, pattern=[0.0, 2.0])

    # percussion: from B onward; C is full taiko + timpani + cymbals
    for b in range(bars):
        t0 = b * bar
        if 8 <= b < 16:
            taiko_bar(mix, t0, beat, [(0.0, 0.6), (2.0, 0.45), (3.5, 0.3)], gain=0.18, freq=58.0)
            mix.add(timpani(hz(chord_root(chords[b])) * 0.5, 1.4), t0, 0.13, 0.0)
        elif b >= 16:
            taiko_bar(mix, t0, beat, [(0.0, 0.9), (1.0, 0.4), (1.5, 0.55), (2.0, 0.8), (2.5, 0.35), (3.0, 0.6), (3.5, 0.45)], gain=0.3, freq=58.0)
            mix.add(timpani(hz(chord_root(chords[b])) * 0.5, 1.5), t0, 0.17, 0.0)
            shaker_bar(mix, t0, beat, 0.5, gain=0.28, accents=2)
            if b % 4 == 3:
                for k in range(4):
                    mix.add(taiko(88.0, 0.4), t0 + (3.0 + k * 0.25) * beat, 0.16 + 0.04 * k, 0.1)
        if b in (8, 16):
            mix.add(cymbal(2.8), t0, 0.32, 0.15)
    mix.add(gong(50.0, 7.0), 16 * bar, 0.27, 0.0)
    mix.add(cymbal(4.0), 23 * bar, 0.25, -0.1)
    for b in (0, 8, 16):
        mix.add(bell(hz("D4"), 4.0, decay=2.2), b * bar, 0.18, -0.2)

    return finish(mix, loop_sec, wet=0.24, decay=3.2, target_rms=0.115, seed=606)


# ---------------------------------------------------------------------------
# manifest + cli
# ---------------------------------------------------------------------------

TRACKS = [
    {"id": "daimiao", "title": "岱庙晨钟", "titleEn": "Morning Bell of Dai Temple",
     "chapter": 1, "bpm": 72, "key": "D 羽 (D minor pentatonic)", "bars": 16,
     "blurb": "晨钟、古琴与低弦——礼始之音，庄重而缓慢地唤醒登山的一天。", "fn": render_daimiao},
    {"id": "hongmen", "title": "红门朝圣", "titleEn": "Pilgrim Road at Hongmen",
     "chapter": 2, "bpm": 96, "key": "G 宫 (G major pentatonic)", "bars": 24,
     "blurb": "笛声与拨弦轻快相和，红门街市的人间烟火与朝圣脚步。", "fn": render_hongmen},
    {"id": "shandao", "title": "林泉问道", "titleEn": "Way Through Pines and Springs",
     "chapter": 3, "bpm": 84, "key": "G 宫 (G major pentatonic)", "bars": 24,
     "blurb": "长笛如风穿林，竖琴似泉——山道幽境，一步一景。", "fn": render_shandao},
    {"id": "yunti", "title": "云梯天险", "titleEn": "Stairway to the Clouds",
     "chapter": 4, "bpm": 100, "key": "D 羽 (D minor pentatonic)", "bars": 24,
     "blurb": "鼓阵、低弦固定音型与号角——十八盘千级云梯的攀登史诗。", "fn": render_yunti},
    {"id": "tiandao", "title": "天街云阙", "titleEn": "Heavenly Street",
     "chapter": 5, "bpm": 76, "key": "F 宫 (F major pentatonic)", "bars": 20,
     "blurb": "天街的云、钟磬与合唱——登上天界后的清朗与仙气。", "fn": render_tiandao},
    {"id": "riguan", "title": "旭日东升", "titleEn": "Sunrise over the Jade Emperor Peak",
     "chapter": 6, "bpm": 84, "key": "D 宫 (D major pentatonic)", "bars": 24,
     "blurb": "全编乐队与合唱的终章——玉皇顶到日观峰，云海日出。", "fn": render_riguan},
]


def write_manifest(entries):
    os.makedirs(OUT_DIR, exist_ok=True)
    payload = {
        "schemaVersion": "taishan-music-1",
        "audioRevision": "audio-v3",
        "description": "6 original Taishan route movements — synthesised with scripts/audio/taishan_music.py (numpy). No third-party audio. Design-level composition, cultural review pending.",
        "license": "original — generated for this project (no external samples)",
        "tracks": entries,
    }
    path = os.path.join(OUT_DIR, "manifest.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    print(f"wrote {path}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", action="append", help="render only this track id (repeatable)")
    args = ap.parse_args()
    os.makedirs(OUT_DIR, exist_ok=True)
    entries = []
    existing = {}
    mpath = os.path.join(OUT_DIR, "manifest.json")
    if os.path.exists(mpath):
        try:
            existing = {t["id"]: t for t in json.load(open(mpath, encoding="utf-8")).get("tracks", [])}
        except Exception:
            existing = {}
    for t in TRACKS:
        if args.only and t["id"] not in args.only:
            if t["id"] in existing:
                entries.append(existing[t["id"]])
            continue
        t0 = time.time()
        stereo = t["fn"]()
        loop_sec = len(stereo) / SR
        path = os.path.join(OUT_DIR, t["id"] + ".mp3")
        nbytes = write_mp3(path, stereo, kbps=160)
        sha = hashlib.sha256(open(path, "rb").read()).hexdigest()
        rms = float(np.sqrt(np.mean(stereo ** 2)))
        entry = {
            "id": t["id"], "title": t["title"], "titleEn": t["titleEn"],
            "chapter": t["chapter"], "bpm": t["bpm"], "key": t["key"],
            "bars": t["bars"], "loopSec": round(loop_sec, 3),
            "file": f"audio/music/{t['id']}.mp3", "bytes": nbytes, "sha256": sha,
            "rms": round(rms, 4), "blurb": t["blurb"],
        }
        entries.append(entry)
        print(f"[music] {t['id']}: {loop_sec:.2f}s, {nbytes/1024:.0f} KB, rms {rms:.3f}, {time.time()-t0:.1f}s")
    write_manifest(entries)


if __name__ == "__main__":
    main()
