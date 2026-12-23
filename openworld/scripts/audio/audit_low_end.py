#!/usr/bin/env python3
"""audit_low_end.py — audio-v3 '去嗡降噪' spectral QA.

Decodes the 6 music + 8 ambience mp3s with ffmpeg (float32 mono 44.1 kHz), then
reports RMS / spectral centroid / <120 Hz energy share / strongest low peak and
compares with the pre-audio-v3 measurements (task-116). Writes
evidence/pano-audio/audio-noise-audit.json and exits 1 on threshold failure.

Usage: python scripts/audio/audit_low_end.py [--ffmpeg <path>] [--out <json>]
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import shutil
import subprocess
import sys

import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PUB = os.path.join(ROOT, "public", "audio")
OUT = os.path.join(ROOT, "evidence", "pano-audio", "audio-noise-audit.json")
SR = 44100
NFFT = 65536
HOP = 22050

# Pre-audio-v3 measurements from the same spectral audit (2026-12-20, before fix).
BASELINE = {
    "music:daimiao": {"rmsDb": -20.3, "low120Pct": 5.1, "centroid": 430, "lowPeak": "147Hz:34dB"},
    "music:hongmen": {"rmsDb": -18.9, "low120Pct": 5.4, "centroid": 576, "lowPeak": "293Hz:31dB"},
    "music:shandao": {"rmsDb": -19.9, "low120Pct": 3.1, "centroid": 474, "lowPeak": "165Hz:27dB"},
    "music:yunti": {"rmsDb": -19.2, "low120Pct": 21.3, "centroid": 443, "lowPeak": "262Hz:31dB"},
    "music:tiandao": {"rmsDb": -19.9, "low120Pct": 2.5, "centroid": 488, "lowPeak": "174Hz:34dB"},
    "music:riguan": {"rmsDb": -18.6, "low120Pct": 13.0, "centroid": 437, "lowPeak": "147Hz:28dB"},
    "ambience:wind": {"rmsDb": -17.5, "low120Pct": 14.6, "centroid": 639, "lowPeak": "(noise)"},
    "ambience:birds": {"rmsDb": -26.9, "low120Pct": 0.0, "centroid": 2512, "lowPeak": "(noise)"},
    "ambience:insects": {"rmsDb": -24.1, "low120Pct": 0.8, "centroid": 5361, "lowPeak": "(noise)"},
    "ambience:stream": {"rmsDb": -22.9, "low120Pct": 0.4, "centroid": 1553, "lowPeak": "(noise)"},
    "ambience:waterfall": {"rmsDb": -19.3, "low120Pct": 42.7, "centroid": 681, "lowPeak": "51Hz:9dB"},
    "ambience:market": {"rmsDb": -23.5, "low120Pct": 19.3, "centroid": 364, "lowPeak": "81Hz:9dB"},
    "ambience:temple": {"rmsDb": -24.4, "low120Pct": 12.9, "centroid": 400, "lowPeak": "73Hz:32dB"},
    "ambience:rain": {"rmsDb": -22.1, "low120Pct": 5.4, "centroid": 4543, "lowPeak": "(noise)"},
}


def find_ffmpeg(explicit):
    for cand in [explicit, os.environ.get("FFMPEG"), shutil.which("ffmpeg"),
                 r"D:\tool\ffmpeg-local\bin\ffmpeg.exe"]:
        if cand and os.path.exists(cand):
            return cand
    return None


def decode(ffmpeg, path):
    res = subprocess.run([ffmpeg, "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if res.returncode != 0:
        raise RuntimeError(res.stderr.decode("utf-8", "replace")[:300])
    return np.frombuffer(res.stdout, dtype=np.float32).astype(np.float64)


def metrics(x):
    n = len(x)
    rms = float(np.sqrt(np.mean(x * x)))
    frames = []
    for s in range(0, n - NFFT, HOP):
        frames.append(np.abs(np.fft.rfft(x[s:s + NFFT] * np.hanning(NFFT))) ** 2)
    F = np.array(frames)
    P = np.mean(F, axis=0)
    fq = np.fft.rfftfreq(NFFT, 1.0 / SR)
    tot = float(P.sum()) + 1e-30
    low = 100.0 * float(P[(fq >= 20) & (fq < 120)].sum()) / tot
    centroid = float((fq * P).sum() / tot)
    peak_prom, peak_hz, peak_cv = 0.0, 0.0, 0.0
    for i in np.where((fq >= 20) & (fq < 300))[0]:
        med = float(np.median(P[max(0, i - 60):i + 61])) + 1e-30
        if P[i] > med * 4 and P[i] >= P[i - 1] and P[i] >= P[i + 1]:
            prom = 10 * np.log10(float(P[i]) / med)
            if prom > peak_prom:
                peak_prom, peak_hz = prom, float(fq[i])
                peak_cv = 1.0 - float(np.std(F[:, i]) / (np.mean(F[:, i]) + 1e-30))
    return {
        "rmsDb": round(20 * np.log10(rms + 1e-12), 1), "low120Pct": round(low, 1),
        "centroid": round(centroid), "lowPeakHz": round(peak_hz), "lowPeakDb": round(peak_prom, 1),
        "lowPeakSteady": round(peak_cv, 2), "rms": round(rms, 4), "peak": round(float(np.max(np.abs(x))), 2),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ffmpeg", default=None)
    ap.add_argument("--out", default=OUT)
    args = ap.parse_args()
    ffmpeg = find_ffmpeg(args.ffmpeg)
    if not ffmpeg:
        print("ffmpeg not found (pass --ffmpeg)")
        return 2
    rows = []
    errors = []
    for group in ("music", "ambience"):
        for path in sorted(glob.glob(os.path.join(PUB, group, "*.mp3"))):
            rid = group + ":" + os.path.splitext(os.path.basename(path))[0]
            x = decode(ffmpeg, path)
            m = metrics(x)
            base = BASELINE.get(rid, {})
            m["id"] = rid
            m["group"] = group
            m["bytes"] = os.path.getsize(path)
            m["baseline"] = base
            if base:
                m["low120ReductionPct"] = round(100 * (1 - m["low120Pct"] / base["low120Pct"]), 0) if base["low120Pct"] > 0 else None
            # thresholds: low drum/rumble share & no clipping
            if group == "music" and m["low120Pct"] > 5.0:
                errors.append(rid + " low120Pct " + str(m["low120Pct"]) + " > 5.0")
            if group == "ambience" and m["low120Pct"] > 2.0:
                errors.append(rid + " low120Pct " + str(m["low120Pct"]) + " > 2.0")
            if m["peak"] > 0.95:
                errors.append(rid + " peak " + str(m["peak"]) + " > 0.95")
            rows.append(m)
    music = [r for r in rows if r["group"] == "music"]
    amb = [r for r in rows if r["group"] == "ambience"]
    report = {
        "schemaVersion": "pano-audio-noise-audit-1",
        "generatedAt": "2026-12-20",
        "ok": len(errors) == 0,
        "errors": errors,
        "method": "ffmpeg decode mono 44.1kHz f32 → mean 65536-pt Hann PSD; low120 = energy share 20–120 Hz; lowPeak = strongest 20–300 Hz narrow peak prominence over local median (±60 bins); baseline = same audit before audio-v3.",
        "summary": {
            "musicLow120PctBefore": round(sum(r["baseline"].get("low120Pct", 0) for r in music), 1),
            "musicLow120PctAfter": round(sum(r["low120Pct"] for r in music), 1),
            "ambienceLow120PctBefore": round(sum(r["baseline"].get("low120Pct", 0) for r in amb), 1),
            "ambienceLow120PctAfter": round(sum(r["low120Pct"] for r in amb), 1),
            "templeLow120PctBefore": 12.9,
            "templeLow120PctAfter": next((r["low120Pct"] for r in amb if r["id"] == "ambience:temple"), None),
            "windLow120PctBefore": 14.6,
            "windLow120PctAfter": next((r["low120Pct"] for r in amb if r["id"] == "ambience:wind"), None),
            "waterfallLow120PctBefore": 42.7,
            "waterfallLow120PctAfter": next((r["low120Pct"] for r in amb if r["id"] == "ambience:waterfall"), None),
            "thresholds": {"musicLow120PctMax": 5.0, "ambienceLow120PctMax": 2.0, "peakMax": 0.95},
        },
        "tracks": rows,
    }
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print("wrote", args.out)
    print("ok=" + str(report["ok"]), json.dumps(report["summary"], ensure_ascii=False))
    if errors:
        print("ERRORS:", *errors, sep="\n - ")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
