"""synthlib — tiny numpy-only offline synth for the Taishan audio score.

Used by scripts/audio/taishan_music.py and taishan_soundscape.py to render
original royalty-free music/ambience as 16-bit stereo WAV -> MP3 (lameenc).
No external sample library; everything is synthesised from oscillators/noise.
"""
from __future__ import annotations

import math
import os
import wave

import numpy as np

SR = 44100


# ---------------------------------------------------------------------------
# notes / time / envelopes / filters
# ---------------------------------------------------------------------------

_NOTE_OFFSETS = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5,
                 "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11}


def midi(note: object) -> int:
    """'D4' / 'F#3' / 'Bb2' / 62 -> MIDI number. ints pass through."""
    if isinstance(note, (int, np.integer)):
        return int(note)
    s = str(note).strip()
    if s[0].isdigit():
        return int(s)
    if len(s) >= 2 and s[-1].isdigit():
        return 12 * (int(s[-1]) + 1) + _NOTE_OFFSETS[s[:-1]]
    raise ValueError(f"bad note: {note!r}")


def hz(note: object) -> float:
    return 440.0 * (2.0 ** ((midi(note) - 69) / 12.0))


def n_of(seconds: float, sr: int = SR) -> int:
    return int(round(seconds * sr))


def asr_env(n: int, attack: float, release: float, sr: int = SR, curve: float = 1.0) -> np.ndarray:
    """Simple attack / sustain / release envelope (seconds)."""
    env = np.ones(n, dtype=np.float64)
    na = min(n, max(0, int(attack * sr)))
    nr = min(n, max(0, int(release * sr)))
    if na > 0:
        env[:na] = np.linspace(0.0, 1.0, na) ** curve
    if nr > 0:
        env[-nr:] *= np.linspace(1.0, 0.0, nr) ** 1.5
    return env


def fft_filter(x: np.ndarray, low: float | None = None, high: float | None = None,
               order: int = 2, sr: int = SR) -> np.ndarray:
    """Zero-phase Butterworth-magnitude filter via FFT (offline render)."""
    n = len(x)
    if n == 0:
        return x
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1.0 / sr)
    f = np.maximum(f, 1e-6)
    H = np.ones_like(f)
    if low is not None and low > 0:
        H *= 1.0 / np.sqrt(1.0 + (f / low) ** (2 * order))
    if high is not None and high > 0:
        H *= 1.0 / np.sqrt(1.0 + (high / f) ** (2 * order))
    return np.fft.irfft(X * H, n)


def _rng(seed: int) -> np.random.Generator:
    return np.random.default_rng(seed)


# ---------------------------------------------------------------------------
# instruments (all mono float64 unless noted)
# ---------------------------------------------------------------------------

def pluck(freq: float, dur: float, *, bright: float = 0.5, decay: float = 1.6,
          seed: int = 1, sr: int = SR) -> np.ndarray:
    """Additive plucked string (guzheng / guqin / harp family)."""
    n = n_of(dur, sr)
    t = np.arange(n, dtype=np.float64) / sr
    out = np.zeros(n)
    for k in range(1, 10):
        f = freq * k * (1.0 + 0.00035 * k * k)
        if f > sr * 0.42:
            break
        amp = (1.0 / (k ** 1.35)) * (bright ** (0.35 * (k - 1)))
        tau = decay * (0.42 + 0.75 / k)
        out += amp * np.exp(-t / tau) * np.sin(2 * np.pi * f * t + 0.13 * k)
    # tiny plectrum noise at the onset
    nc = min(n, int(0.012 * sr))
    if nc > 0:
        out[:nc] += 0.18 * bright * _rng(seed).standard_normal(nc) * np.linspace(1.0, 0.0, nc)
    na = min(n, int(0.003 * sr))
    if na > 0:
        out[:na] *= np.linspace(0.0, 1.0, na)
    nr = min(n, int(0.06 * sr))
    if nr > 0:
        out[-nr:] *= np.linspace(1.0, 0.0, nr)
    return out / 1.7


def flute(freq: float, dur: float, *, vibrato: float = 0.0038, vib_hz: float = 5.1,
          breath: float = 0.035, seed: int = 3, sr: int = SR) -> np.ndarray:
    """Bamboo-flute-ish lead: sine + low harmonics + breath noise + delayed vibrato."""
    n = n_of(dur, sr)
    if n <= 0:
        return np.zeros(0)
    t = np.arange(n, dtype=np.float64) / sr
    vib = 1.0 + vibrato * np.sin(2 * np.pi * vib_hz * t + 0.6) * np.clip((t - 0.16) / 0.5, 0.0, 1.0)
    phase = 2 * np.pi * np.cumsum(freq * vib) / sr
    tone = np.sin(phase) + 0.30 * np.sin(2 * phase + 0.4) + 0.11 * np.sin(3 * phase + 0.2) + 0.045 * np.sin(4 * phase)
    noise = _rng(seed).standard_normal(n)
    noise = fft_filter(noise, low=min(freq * 1.5, 6000.0), high=min(freq * 7.0, 9000.0), order=1)
    env = asr_env(n, 0.065, min(0.22, dur * 0.4))
    swell = 0.86 + 0.14 * np.sin(np.pi * np.clip(t / max(dur, 0.01), 0.0, 1.0))
    return (tone + breath * noise) * env * swell * 0.6


def strings(freq: float, dur: float, *, attack: float = 0.35, release: float = 0.45,
            cutoff: float = 1700.0, detune: float = 0.0055, voices: int = 3,
            sr: int = SR) -> np.ndarray:
    """Detuned sawtooth string section through an FFT low-pass."""
    n = n_of(dur, sr)
    if n <= 0:
        return np.zeros(0)
    t = np.arange(n, dtype=np.float64) / sr
    out = np.zeros(n)
    for i in range(voices):
        cents = (i - (voices - 1) / 2.0) * detune
        f = freq * (1.0 + cents) * (1.0 + 0.0016 * np.sin(2 * np.pi * (4.3 + 0.35 * i) * t + i))
        ph = 2 * np.pi * np.cumsum(f) / sr + i * 1.37
        saw = 2.0 * ((ph / (2 * np.pi)) % 1.0) - 1.0
        out += saw
    out = fft_filter(out, low=cutoff, order=2)
    out *= asr_env(n, min(attack, dur * 0.5), min(release, dur * 0.5))
    return out / max(1, voices) * 0.55


def brass(freq: float, dur: float, *, attack: float = 0.07, release: float = 0.18,
          cutoff: float = 2100.0, sr: int = SR) -> np.ndarray:
    """Horn / low brass: saw + pulse-ish harmonics, low-passed."""
    n = n_of(dur, sr)
    if n <= 0:
        return np.zeros(0)
    t = np.arange(n, dtype=np.float64) / sr
    f = freq * (1.0 + 0.002 * np.sin(2 * np.pi * 4.8 * t))
    ph = 2 * np.pi * np.cumsum(f) / sr
    raw = np.zeros(n)
    for k in range(1, 13):
        if freq * k > sr * 0.42:
            break
        raw += (1.0 / k) * np.sin(k * ph + 0.11 * k)
    raw += 0.35 * np.sin(0.5 * ph)
    out = fft_filter(raw, low=cutoff, order=2)
    env = asr_env(n, min(attack, dur * 0.4), min(release, dur * 0.4), curve=0.8)
    return out * env * 0.32


def choir(freq: float, dur: float, *, vowel: str = "ah", attack: float = 0.45,
          release: float = 0.6, sr: int = SR) -> np.ndarray:
    """Formant-weighted additive choir pad (no intelligible words)."""
    n = n_of(dur, sr)
    if n <= 0:
        return np.zeros(0)
    t = np.arange(n, dtype=np.float64) / sr
    formants = {
        "ah": [(700.0, 1.0, 120.0), (1220.0, 0.55, 180.0), (2600.0, 0.25, 300.0)],
        "oh": [(450.0, 1.0, 90.0), (800.0, 0.5, 140.0), (2830.0, 0.2, 320.0)],
        "oo": [(320.0, 1.0, 70.0), (700.0, 0.3, 110.0), (2500.0, 0.12, 300.0)],
    }[vowel]
    out = np.zeros(n)
    rng = _rng(int(abs(freq) * 7) + 11)
    for v in range(3):
        det = 1.0 + (v - 1) * 0.0045
        fv = freq * det * (1.0 + 0.0022 * np.sin(2 * np.pi * (4.4 + 0.3 * v) * t + v))
        phase = 2 * np.pi * np.cumsum(fv) / sr
        for k in range(1, 22):
            f = fv[0] * k if np.ndim(fv) else freq * k
            if f > 3600:
                break
            w = 0.0
            for fc, g, bw in formants:
                w += g * math.exp(-0.5 * ((f - fc) / bw) ** 2)
            w += 0.02
            out += w * np.sin(k * phase + 0.4 * v + 0.2 * k) / (1.0 + 0.35 * (k - 1))
    out += 0.015 * rng.standard_normal(n)
    out = fft_filter(out, low=3200.0, order=1)
    out *= asr_env(n, min(attack, dur * 0.5), min(release, dur * 0.5))
    return out * 0.22


def bell(freq: float, dur: float = 5.0, *, decay: float = 2.8, sr: int = SR) -> np.ndarray:
    """Temple bell: inharmonic partials with per-partial decay."""
    n = n_of(dur, sr)
    t = np.arange(n, dtype=np.float64) / sr
    ratios = [0.5, 1.0, 1.19, 1.56, 2.0, 2.66, 3.14, 4.1, 5.4]
    amps = [0.45, 1.0, 0.55, 0.38, 0.32, 0.2, 0.15, 0.09, 0.05]
    out = np.zeros(n)
    for i, (r, a) in enumerate(zip(ratios, amps)):
        f = freq * r
        if f > sr * 0.42:
            continue
        tau = decay * (0.55 + 0.45 / (1.0 + i * 0.55))
        out += a * np.exp(-t / tau) * np.sin(2 * np.pi * f * t + 0.7 * i)
    na = min(n, int(0.004 * sr))
    if na > 0:
        out[:na] *= np.linspace(0.0, 1.0, na)
    nr = min(n, int(0.08 * sr))
    if nr > 0:
        out[-nr:] *= np.linspace(1.0, 0.0, nr)
    return out * 0.45


def taiko(freq: float = 64.0, dur: float = 0.75, *, sr: int = SR, seed: int = 5) -> np.ndarray:
    """Low taiko-ish drum: pitch-swept body + short noise thump."""
    n = n_of(dur, sr)
    t = np.arange(n, dtype=np.float64) / sr
    sweep = freq * (1.0 + 0.85 * np.exp(-t / 0.045))
    body = np.sin(2 * np.pi * np.cumsum(sweep) / sr) * np.exp(-t / (dur * 0.28))
    body += 0.35 * np.sin(2 * np.pi * freq * 1.52 * t) * np.exp(-t / (dur * 0.15))
    noise = fft_filter(_rng(seed).standard_normal(n), low=350.0, high=2400.0, order=1)
    noise *= np.exp(-t / 0.055) * 0.5
    out = body + noise
    na = min(n, int(0.002 * sr))
    if na > 0:
        out[:na] *= np.linspace(0.0, 1.0, na)
    nr = min(n, int(0.06 * sr))
    if nr > 0:
        out[-nr:] *= np.linspace(1.0, 0.0, nr)
    return out * 0.75


def timpani(freq: float = 98.0, dur: float = 1.6, *, sr: int = SR, seed: int = 7) -> np.ndarray:
    n = n_of(dur, sr)
    t = np.arange(n, dtype=np.float64) / sr
    sweep = freq * (1.0 + 0.32 * np.exp(-t / 0.09))
    body = np.sin(2 * np.pi * np.cumsum(sweep) / sr) * np.exp(-t / (dur * 0.32))
    body += 0.3 * np.sin(2 * np.pi * freq * 1.49 * t) * np.exp(-t / (dur * 0.16))
    noise = fft_filter(_rng(seed).standard_normal(n), low=150.0, high=900.0, order=1) * np.exp(-t / 0.12) * 0.3
    out = body + noise
    na = min(n, int(0.004 * sr))
    if na > 0:
        out[:na] *= np.linspace(0.0, 1.0, na)
    nr = min(n, int(0.12 * sr))
    if nr > 0:
        out[-nr:] *= np.linspace(1.0, 0.0, nr)
    return out * 0.6


def gong(freq: float = 55.0, dur: float = 6.0, *, sr: int = SR, seed: int = 9) -> np.ndarray:
    n = n_of(dur, sr)
    t = np.arange(n, dtype=np.float64) / sr
    out = np.zeros(n)
    for i, r in enumerate([1.0, 1.47, 2.09, 2.56, 3.1, 4.2, 5.31]):
        f = freq * r
        if f > sr * 0.4:
            continue
        out += (0.8 / (1 + i * 0.5)) * np.exp(-t / (dur * (0.35 - 0.03 * i))) * np.sin(2 * np.pi * f * t + i)
    noise = fft_filter(_rng(seed).standard_normal(n), low=120.0, high=1800.0, order=1) * np.exp(-t / (dur * 0.25)) * 0.4
    env = np.clip(t / 0.12, 0.0, 1.0)
    out = (out + noise) * env
    nr = min(n, int(0.4 * sr))
    out[-nr:] *= np.linspace(1.0, 0.0, nr)
    return out * 0.35


def cymbal(dur: float = 2.5, *, sr: int = SR, seed: int = 13) -> np.ndarray:
    """Soft crash / swell cymbal from high-passed noise."""
    n = n_of(dur, sr)
    t = np.arange(n, dtype=np.float64) / sr
    noise = _rng(seed).standard_normal(n)
    noise = fft_filter(noise, low=2800.0, order=2)
    env = (1.0 - np.exp(-t / 0.05)) * np.exp(-t / (dur * 0.35))
    na = min(n, int(0.008 * sr))
    env[:na] *= np.linspace(0.0, 1.0, na)
    return noise * env * 0.18


def woodblock(freq: float = 1100.0, dur: float = 0.09, *, sr: int = SR) -> np.ndarray:
    n = n_of(dur, sr)
    t = np.arange(n, dtype=np.float64) / sr
    out = np.sin(2 * np.pi * freq * t) * np.exp(-t / 0.018) + 0.4 * np.sin(2 * np.pi * freq * 2.3 * t) * np.exp(-t / 0.01)
    nr = min(n, int(0.01 * sr))
    out[-nr:] *= np.linspace(1.0, 0.0, nr)
    return out * 0.35


def shaker(dur: float = 0.12, *, sr: int = SR, seed: int = 17) -> np.ndarray:
    n = n_of(dur, sr)
    t = np.arange(n, dtype=np.float64) / sr
    noise = fft_filter(_rng(seed).standard_normal(n), low=1800.0, high=9000.0, order=1)
    env = np.minimum(t / 0.012, 1.0) * np.exp(-t / 0.035)
    return noise * env * 0.16


# ---------------------------------------------------------------------------
# mixing / spatial / loop / io
# ---------------------------------------------------------------------------

class Mix:
    """Stereo float buffer with per-event equal-power panning."""

    def __init__(self, seconds: float, sr: int = SR):
        self.sr = sr
        self.n = n_of(seconds, sr)
        self.L = np.zeros(self.n, dtype=np.float64)
        self.R = np.zeros(self.n, dtype=np.float64)

    def add(self, x: np.ndarray, at: float, gain: float = 1.0, pan: float = 0.0) -> None:
        if x is None or len(x) == 0:
            return
        i0 = int(round(at * self.sr))
        if i0 >= self.n or i0 + len(x) <= 0:
            return
        src0 = max(0, -i0)
        dst0 = max(0, i0)
        m = min(len(x) - src0, self.n - dst0)
        if m <= 0:
            return
        p = max(-1.0, min(1.0, pan))
        gl = math.cos((p + 1.0) * math.pi / 4.0) * gain
        gr = math.sin((p + 1.0) * math.pi / 4.0) * gain
        chunk = x[src0:src0 + m]
        self.L[dst0:dst0 + m] += chunk * gl
        self.R[dst0:dst0 + m] += chunk * gr

    def add_stereo(self, stereo: np.ndarray, at: float, gain: float = 1.0) -> None:
        i0 = int(round(at * self.sr))
        if i0 >= self.n or i0 + len(stereo) <= 0:
            return
        src0 = max(0, -i0)
        dst0 = max(0, i0)
        m = min(len(stereo) - src0, self.n - dst0)
        if m <= 0:
            return
        self.L[dst0:dst0 + m] += stereo[src0:src0 + m, 0] * gain
        self.R[dst0:dst0 + m] += stereo[src0:src0 + m, 1] * gain

    def stereo(self) -> np.ndarray:
        return np.stack([self.L, self.R], axis=1).copy()


def reverb(stereo: np.ndarray, wet: float = 0.24, decay_s: float = 3.0,
           predelay_s: float = 0.02, seed: int = 42, sr: int = SR) -> np.ndarray:
    """Convolution reverb with a synthetic stereo exponential-noise IR."""
    if wet <= 0:
        return stereo
    n = len(stereo)
    m = min(n_of(decay_s * 2.2, sr), max(1, n))
    t = np.arange(m, dtype=np.float64) / sr
    rng = np.random.default_rng(seed)
    ir = rng.standard_normal((2, m))
    ir[:, :n_of(predelay_s, sr)] = 0.0
    env = np.exp(-t / (decay_s / 5.2))
    ir *= env
    # shape the tail (less harsh)
    for ch in range(2):
        ir[ch] = fft_filter(ir[ch], low=4200.0, order=1)
    # normalise energy so wet is roughly comparable to dry
    ir /= np.sqrt(np.sum(ir ** 2, axis=1, keepdims=True) + 1e-12)
    nfft = 1 << int(math.ceil(math.log2(n + m - 1)))
    out = stereo.copy()
    for ch in range(2):
        X = np.fft.rfft(stereo[:, ch], nfft)
        H = np.fft.rfft(ir[ch], nfft)
        wetsig = np.fft.irfft(X * H, nfft)[:n]
        out[:, ch] += wet * wetsig * 14.0
    return out


def fold_loop(stereo: np.ndarray, loop_sec: float, tail_sec: float, sr: int = SR) -> np.ndarray:
    """Fold the reverb tail back into the head for a seamless loop."""
    n = n_of(loop_sec, sr)
    tail = min(n_of(tail_sec, sr), max(0, len(stereo) - n))
    out = stereo[:n].copy()
    if tail > 0:
        out[:tail] += stereo[n:n + tail]
    return out


def normalize(stereo: np.ndarray, *, target_rms: float = 0.1, peak_cap: float = 0.94) -> np.ndarray:
    out = stereo.astype(np.float64, copy=True)
    rms = math.sqrt(float(np.mean(out ** 2)) + 1e-12)
    if rms > 0:
        out *= target_rms / rms
    peak = float(np.max(np.abs(out))) if out.size else 0.0
    if peak > peak_cap:
        out *= peak_cap / peak
    return out


def write_wav(path: str, stereo: np.ndarray, sr: int = SR) -> None:
    pcm = np.clip(stereo * 32767.0, -32768, 32767).astype(np.int16)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())



def tame_low_end(stereo: np.ndarray, *, highpass_hz: float = 80.0, shelf_db: float = -8.0,
                 shelf_hz: float = 220.0, order: int = 2, sr: int = SR) -> np.ndarray:
    """Audio-v3 low-end cleanup: zero-phase high-pass + low shelf (去掉低频嗡嗡/隆隆).

    The first audio pass had a sustained D2/A2 low-string bed in the music and
    the temple layer plus a 90 Hz-highpassed pink-noise wind; on speakers that
    read as a continuous low hum / rumble. This gentle master stage trims the
    sub/low band without touching the melody band (flute, pluck, bells...).
    """
    x = np.asarray(stereo, dtype=np.float64)
    n = len(x)
    if n == 0:
        return x
    f = np.fft.rfftfreq(n, 1.0 / sr)
    f = np.maximum(f, 1e-6)
    h = 1.0 / np.sqrt(1.0 + (highpass_hz / f) ** (2 * order))
    g = 10.0 ** (shelf_db / 20.0)
    h *= 1.0 - (1.0 - g) / (1.0 + (f / shelf_hz) ** 2)
    if x.ndim == 1:
        return np.fft.irfft(np.fft.rfft(x) * h, n)
    out = np.empty_like(x)
    for ch in range(x.shape[1]):
        out[:, ch] = np.fft.irfft(np.fft.rfft(x[:, ch]) * h, n)
    return out

def write_mp3(path: str, stereo: np.ndarray, *, sr: int = SR, kbps: int = 128) -> int:
    import lameenc
    pcm = np.clip(stereo * 32767.0, -32768, 32767).astype(np.int16)
    enc = lameenc.Encoder()
    enc.set_in_sample_rate(sr)
    enc.set_out_sample_rate(sr)
    enc.set_channels(2)
    enc.set_bit_rate(kbps)
    enc.set_quality(2)
    data = enc.encode(pcm.tobytes()) + enc.flush()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)
    return len(data)


# ---------------------------------------------------------------------------
# sequencing helpers
# ---------------------------------------------------------------------------

def parse_seq(text: str) -> list[tuple[str | None, float]]:
    """Parse 'D4:1 A4:1.5 r:0.5 | ...' -> [(note|None, beats), ...]."""
    out: list[tuple[str | None, float]] = []
    for tok in text.replace("|", " ").split():
        name, _, beats = tok.partition(":")
        out.append((None if name in ("r", "-", "rest") else name, float(beats)))
    return out


def play_seq(mix: Mix, seq: list[tuple[str | None, float]], start: float, beat: float,
             voice, *, gain: float = 1.0, pan: float = 0.0, transpose: int = 0,
             gate: float = 1.0, min_dur: float = 0.08) -> float:
    """Schedule seq on a mono voice. Returns end time (seconds)."""
    t = start
    for note, beats in seq:
        dur = beats * beat
        if note is not None:
            f = hz(midi(note) + transpose)
            d = max(min_dur, dur * gate)
            x = voice(f, d) if callable(voice) else None
            if x is not None:
                mix.add(x, t, gain, pan)
        t += dur
    return t


CHORDS: dict[str, list[str]] = {
    "Dm": ["D3", "F3", "A3"],
    "Dm7": ["D3", "F3", "A3", "C4"],
    "F": ["F3", "A3", "C4"],
    "C": ["C3", "E3", "G3"],
    "Bb": ["Bb2", "D3", "F3"],
    "Am": ["A2", "C3", "E3"],
    "G": ["G2", "B2", "D3"],
    "D": ["D3", "F#3", "A3"],
    "Em": ["E3", "G3", "B3"],
    "Bm": ["B2", "D3", "F#3"],
    "A": ["A2", "C#3", "E3"],
    "Gmaj": ["G3", "B3", "D4"],
    "Cmaj": ["C4", "E4", "G4"],
    "Fmaj": ["F3", "A3", "C4"],
    "Dmaj": ["D3", "F#3", "A3"],
    "F#m": ["F#3", "A3", "C#4"],
}


def chord_notes(name: str) -> list[str]:
    return CHORDS[name]


def chord_root(name: str) -> str:
    return CHORDS[name][0]


def transpose_note(name: str, semis: int) -> str:
    names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    m = midi(name) + semis
    return f"{names[m % 12]}{m // 12 - 1}"


def add_pad(mix: Mix, chords: list[str], start: float, beat: float, bars: int,
            *, voice=strings, gain: float = 0.22, octave: int = 0,
            pan_spread: float = 0.45, voice_kwargs: dict | None = None) -> None:
    """Sustain chord tones for each bar (4/4)."""
    kw = dict(voice_kwargs or {})
    bar_s = beat * 4
    for i in range(bars):
        name = chords[i % len(chords)]
        notes = chord_notes(name)
        for j, n in enumerate(notes):
            f = hz(midi(n) + 12 * octave)
            dur = bar_s * 1.04
            x = voice(f, dur, **kw)
            pan = (j - (len(notes) - 1) / 2) * pan_spread
            mix.add(x, start + i * bar_s, gain, pan)


def add_arp(mix: Mix, chords: list[str], start: float, beat: float, bars: int,
            steps: list[int], *, voice=pluck, gain: float = 0.2, octave: int = 1,
            step_beats: float = 0.5, pan: float = 0.0, voice_kwargs: dict | None = None,
            gate: float = 0.95) -> None:
    """Arpeggiate chord tones: steps index chord notes (with octave wraparound)."""
    kw = dict(voice_kwargs or {})
    bar_s = beat * 4
    for i in range(bars):
        name = chords[i % len(chords)]
        notes = chord_notes(name)
        for k in range(len(steps)):
            idx = steps[k]
            base = notes[idx % len(notes)]
            octv = octave + (idx // len(notes))
            f = hz(midi(base) + 12 * octv)
            d = max(0.12, step_beats * beat * gate)
            x = voice(f, d, **kw)
            mix.add(x, start + i * bar_s + k * step_beats * beat, gain, pan + 0.12 * (k % 3 - 1))


def add_bass(mix: Mix, chords: list[str], start: float, beat: float, bars: int,
             *, gain: float = 0.32, octave: int = -1, pattern: list[float] | None = None) -> None:
    """Simple sine/triangle bass on beat positions (default: half notes on root)."""
    if pattern is None:
        pattern = [0.0, 2.0]
    bar_s = beat * 4
    for i in range(bars):
        name = chords[i % len(chords)]
        root = chord_root(name)
        for b in pattern:
            f = hz(midi(root) + 12 * octave)
            dur = 1.6 * beat if b == 0.0 else 1.0 * beat
            n_out = n_of(dur)
            t = np.arange(n_out) / SR
            env = asr_env(n_out, 0.02, 0.25)
            x = (np.sin(2 * np.pi * f * t) + 0.28 * np.sin(4 * np.pi * f * t)) * env * 0.55
            mix.add(x, start + i * bar_s + b * beat, gain, 0.0)
