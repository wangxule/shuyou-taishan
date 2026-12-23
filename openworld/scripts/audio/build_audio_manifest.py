#!/usr/bin/env python3
"""build_audio_manifest.py — merge music + ambience + guide manifests and verify assets.

Audio-v2 (task-112): guide covers 26 stations + 28 POI auto-guide entries.
Run from openworld/:  python scripts/audio/build_audio_manifest.py
Writes public/audio/manifest.json and prints a QA summary; exits 1 on missing/hash mismatch.
"""
from __future__ import annotations

import hashlib
import json
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PUB = os.path.join(ROOT, "public")


def sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> int:
    music = json.load(open(os.path.join(PUB, "audio", "music", "manifest.json"), encoding="utf-8"))
    amb = json.load(open(os.path.join(PUB, "audio", "ambience", "manifest.json"), encoding="utf-8"))
    gman = json.load(open(os.path.join(PUB, "audio", "guide", "manifest.json"), encoding="utf-8"))
    guide = json.load(open(os.path.join(PUB, "audio", "guide.json"), encoding="utf-8"))
    g_st = gman["stations"]
    g_poi = gman.get("pois", [])
    g_hist = gman.get("history", [])

    errors: list[str] = []
    total_bytes = 0
    for group, entries in (("music", music["tracks"]), ("ambience", amb["layers"]), ("guide", g_st + g_poi + g_hist)):
        for e in entries:
            p = os.path.join(PUB, e["audio"] if group == "guide" else e["file"])
            if not os.path.exists(p):
                errors.append(f"{group}:{e['id']} missing file {p}")
                continue
            actual = os.path.getsize(p)
            total_bytes += actual
            if actual != e["bytes"]:
                errors.append(f"{group}:{e['id']} bytes {actual} != {e['bytes']}")
            if sha256(p) != e["sha256"]:
                errors.append(f"{group}:{e['id']} sha256 mismatch")

    if len(guide["stations"]) != 26:
        errors.append(f"guide station count {len(guide['stations'])} != 26")
    if len(guide.get("pois", [])) != 28:
        errors.append(f"guide poi count {len(guide.get('pois', []))} != 28")
    if len(g_poi) != len(guide.get("pois", [])):
        errors.append("guide manifest pois != guide.json pois")
    if [s["id"] for s in guide["stations"]] != [s["id"] for s in g_st]:
        errors.append("guide manifest station ids/order != guide.json stations")
    if len(guide.get("history", [])) != 7:
        errors.append(f"guide history count {len(guide.get('history', []))} != 7")
    if len(g_hist) != len(guide.get("history", [])):
        errors.append("guide manifest history != guide.json history")
    if [s["id"] for s in guide.get("history", [])] != [s["id"] for s in g_hist]:
        errors.append("guide manifest history ids/order != guide.json history")

    # station ids must match route-stations.json (same 26 ids, same order)
    rs = json.load(open(os.path.join(ROOT, "world-src", "route-stations.json"), encoding="utf-8"))
    rs_ids = [s["id"] for s in rs["stations"]]
    gd_ids = [s["id"] for s in guide["stations"]]
    if rs_ids != gd_ids:
        errors.append("guide station ids/order != route-stations.json")

    # Audio-v2 auto-guide data: every trigger needs finite x/z + positive radius; POI station must exist.
    for st in guide["stations"]:
        if not isinstance(st.get("x"), (int, float)) or not isinstance(st.get("z"), (int, float)):
            errors.append(f"station {st['id']} missing auto-guide x/z")
    seen_triggers = set(gd_ids)
    for p in guide.get("pois", []):
        if p["id"] in seen_triggers:
            errors.append(f"duplicate trigger id {p['id']}")
        seen_triggers.add(p["id"])
        if not isinstance(p.get("x"), (int, float)) or not isinstance(p.get("z"), (int, float)):
            errors.append(f"poi {p['id']} missing x/z")
        if not isinstance(p.get("radiusM"), (int, float)) or p["radiusM"] <= 0:
            errors.append(f"poi {p['id']} invalid radiusM")
        if p.get("stationId") not in gd_ids:
            errors.append(f"poi {p['id']} stationId {p.get('stationId')} not a station")

    # Audio-v4: 33 site-linked poems + 7 Fengshan history chapters (plus poemIds).
    poems = guide.get("poems", [])
    if len(poems) != 33:
        errors.append(f"guide poem count {len(poems)} != 33")
    poem_ids = [p["id"] for p in poems]
    if len(set(poem_ids)) != len(poem_ids):
        errors.append("duplicate poem ids")
    for s in guide["stations"]:
        pids = s.get("poemIds", [])
        if not pids or any(pid not in poem_ids for pid in pids):
            errors.append(f"station {s['id']} poemIds invalid")
    if len([p for p in guide.get("poems", []) if p.get("stationId")]) != 33:
        errors.append("poem stationId missing")
    for h in guide.get("history", []):
        if not h.get("text") or not isinstance(h.get("order"), int):
            errors.append(f"history {h.get('id')} missing text/order")
        if not h.get("audio") or len(h.get("cues", [])) < 2:
            errors.append(f"history {h.get('id')} missing audio/cues")

    payload = {
        "schemaVersion": "taishan-audio-2",
        "audioRevision": "audio-v4",
        "generatedAt": "2026-12-20",
        "description": "Taishan audio experience: 6 original route movements + 8 ambience layers + 26 station narrations (now with site-linked poems/classics recited) + 28 POI narrations + 7 Fengshan history chapters (TTS) + 33 site-linked poems + subtitles + auto-guide triggers + AI guide content. audio-v4: poetry/history enrichment; audio-v3: low-drone/low-rumble cleanup + higher bitrates. All audio synthesised / TTS-generated for this project; no third-party audio.",
        "license": "original — generated for this project (no external samples); narration text is design-level and pending cultural review",
        "music": {"tracks": music["tracks"]},
        "ambience": {"layers": amb["layers"]},
        "guide": {
            "data": "audio/guide.json",
            "manifest": "audio/guide/manifest.json",
            "voice": gman.get("voice"),
            "rate": gman.get("rate"),
            "stationCount": len(g_st),
            "poiCount": len(g_poi),
            "historyCount": len(g_hist),
            "poemCount": len(poems),
            "totalDurationSec": round(sum(x["durationSec"] for x in g_st + g_poi + g_hist), 1),
            "stationDurationSec": round(sum(x["durationSec"] for x in g_st), 1),
            "poiDurationSec": round(sum(x["durationSec"] for x in g_poi), 1),
            "historyDurationSec": round(sum(x["durationSec"] for x in g_hist), 1),
            "autoGuide": guide.get("autoGuide", {}),
        },
        "totals": {"bytes": total_bytes, "musicBytes": sum(x["bytes"] for x in music["tracks"]),
                   "ambienceBytes": sum(x["bytes"] for x in amb["layers"]),
                   "guideBytes": sum(x["bytes"] for x in g_st + g_poi + g_hist)},
    }
    if errors:
        print("AUDIO MANIFEST ERRORS:", *errors, sep="\n - ")
        return 1
    with open(os.path.join(PUB, "audio", "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    print(f"OK: music={len(music['tracks'])} ambience={len(amb['layers'])} guide={len(g_st)} stations + {len(g_poi)} POIs + {len(g_hist)} history total={total_bytes/1024/1024:.2f} MB")
    print(f"guide audio total: {payload['guide']['totalDurationSec']} s (stations {payload['guide']['stationDurationSec']} s, pois {payload['guide']['poiDurationSec']} s, history {payload['guide']['historyDurationSec']} s)")
    for k in ("musicBytes", "ambienceBytes", "guideBytes"):
        print(f"  {k}: {payload['totals'][k]/1024/1024:.2f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
