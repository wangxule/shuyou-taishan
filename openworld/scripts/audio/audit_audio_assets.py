#!/usr/bin/env python3
"""audit_audio_assets.py — QA audit of the task-111 audio assets + guide data.

Writes evidence/pano-audio/audio-assets-qa.json and exits 1 on any failure.
Uses mutagen (optional; pip install mutagen) to verify the actual mp3 durations.
"""
from __future__ import annotations

import hashlib
import json
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PUB = os.path.join(ROOT, "public")
OUT = os.path.join(ROOT, "evidence", "pano-audio", "audio-assets-qa.json")


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main():
    music = json.load(open(os.path.join(PUB, "audio", "music", "manifest.json"), encoding="utf-8"))
    amb = json.load(open(os.path.join(PUB, "audio", "ambience", "manifest.json"), encoding="utf-8"))
    gman = json.load(open(os.path.join(PUB, "audio", "guide", "manifest.json"), encoding="utf-8"))
    guide = json.load(open(os.path.join(PUB, "audio", "guide.json"), encoding="utf-8"))
    errors = []
    try:
        from mutagen.mp3 import MP3
    except Exception:
        MP3 = None

    def mp3_duration(rel):
        if MP3 is None:
            return None
        try:
            return round(float(MP3(os.path.join(PUB, rel)).info.length), 3)
        except Exception as exc:
            errors.append(f"{rel}: mutagen {exc}")
            return None

    music_rows = []
    for t in music["tracks"]:
        p = os.path.join(PUB, t["file"])
        ok = os.path.exists(p)
        row = {"id": t["id"], "title": t["title"], "file": t["file"], "loopSec": t["loopSec"],
               "bpm": t["bpm"], "key": t["key"], "bars": t["bars"], "bytes": t["bytes"],
               "rms": t.get("rms"), "exists": ok, "sha256Ok": ok and sha256(p) == t["sha256"],
               "mp3DurationSec": mp3_duration(t["file"]) if ok else None}
        if ok and row["mp3DurationSec"] is not None and abs(row["mp3DurationSec"] - t["loopSec"]) > 1.5:
            errors.append(f"music {t['id']} mp3 duration {row['mp3DurationSec']} vs loopSec {t['loopSec']}")
        if not row["sha256Ok"]:
            errors.append(f"music {t['id']} sha mismatch")
        music_rows.append(row)

    amb_rows = []
    for l in amb["layers"]:
        p = os.path.join(PUB, l["file"])
        ok = os.path.exists(p)
        row = {"id": l["id"], "title": l["title"], "file": l["file"], "loopSec": l["loopSec"],
               "bytes": l["bytes"], "rms": l.get("rms"), "exists": ok,
               "sha256Ok": ok and sha256(p) == l["sha256"],
               "mp3DurationSec": mp3_duration(l["file"]) if ok else None}
        if ok and row["mp3DurationSec"] is not None and abs(row["mp3DurationSec"] - l["loopSec"]) > 1.5:
            errors.append(f"ambience {l['id']} mp3 duration {row['mp3DurationSec']} vs loopSec {l['loopSec']}")
        if not row["sha256Ok"]:
            errors.append(f"ambience {l['id']} sha mismatch")
        amb_rows.append(row)

    guide_rows = []
    station_ids = [s["id"] for s in guide["stations"]]
    groups = ([(s, "station") for s in guide["stations"]]
              + [(p, "poi") for p in guide.get("pois", [])]
              + [(h, "history") for h in guide.get("history", [])])
    for s, gkind in groups:
        p = os.path.join(PUB, s["audio"])
        ok = os.path.exists(p)
        dur = mp3_duration(s["audio"]) if ok else None
        cues = s.get("cues", [])
        row = {"id": s["id"], "name": s["name"], "group": gkind,
               "kind": s.get("kind") or ("history" if gkind == "history" else None),
               "stationId": s.get("stationId"), "era": s.get("era"),
               "s": s.get("s"), "x": s.get("x"), "z": s.get("z"), "radiusM": s.get("radiusM"),
               "poi": gkind == "poi", "history": gkind == "history", "audio": s["audio"],
               "durationSec": s["durationSec"], "mp3DurationSec": dur, "bytes": os.path.getsize(p) if ok else 0,
               "cues": len(cues), "anecdotes": len(s.get("anecdotes", [])), "qa": len(s.get("qa", [])),
               "narrationChars": len(s.get("narration", s.get("text", ""))), "exists": ok}
        if not ok:
            errors.append(f"guide {s['id']} missing audio")
        if dur is not None and abs(dur - s["durationSec"]) > 1.2:
            errors.append(f"guide {s['id']} duration {dur} vs {s['durationSec']}")
        if len(cues) < 2:
            errors.append(f"guide {s['id']} has <2 cues")
        guide_rows.append(row)

    id_ok = [s["id"] for s in guide["stations"]] == [s["id"] for s in json.load(open(os.path.join(ROOT, "world-src", "route-stations.json"), encoding="utf-8"))["stations"]]
    if not id_ok:
        errors.append("guide station ids/order != route-stations.json")
    if len(guide["stations"]) != 26:
        errors.append("guide station count != 26")
    if len(guide.get("pois", [])) != 28:
        errors.append("guide poi count != 28")
    for p in guide.get("pois", []):
        if not isinstance(p.get("x"), (int, float)) or not isinstance(p.get("z"), (int, float)):
            errors.append(f"poi {p['id']} missing x/z")
        if p.get("stationId") not in station_ids:
            errors.append(f"poi {p['id']} bad stationId")
        if not p.get("audio") or len(p.get("cues", [])) < 2:
            errors.append(f"poi {p['id']} missing audio/cues")

    # audio-v4: 33 site-linked poems + 7 Fengshan history chapters.
    poems = guide.get("poems", [])
    history = guide.get("history", [])
    if len(poems) != 33:
        errors.append(f"guide poem count {len(poems)} != 33")
    if len(history) != 7:
        errors.append(f"guide history count {len(history)} != 7")
    poem_ids = [p["id"] for p in poems]
    if len(set(poem_ids)) != len(poem_ids):
        errors.append("duplicate poem ids")
    for p in poems:
        for k in ("title", "author", "dynasty", "text"):
            if not p.get(k):
                errors.append(f"poem {p.get('id')} missing {k}")
        if p.get("stationId") not in station_ids:
            errors.append(f"poem {p.get('id')} bad stationId")
        if not p.get("sourceRefs"):
            errors.append(f"poem {p.get('id')} missing sourceRefs")
    for st in guide["stations"]:
        pids = st.get("poemIds", [])
        if not pids:
            errors.append(f"station {st['id']} has no poemIds")
        if any(x not in poem_ids for x in pids):
            errors.append(f"station {st['id']} has unknown poemId")
    for h in history:
        if not h.get("text") or not h.get("title") or not h.get("name"):
            errors.append(f"history {h.get('id')} missing text/title/name")
        if not h.get("audio") or len(h.get("cues", [])) < 2:
            errors.append(f"history {h.get('id')} missing audio/cues")
        if not h.get("sourceRefs"):
            errors.append(f"history {h.get('id')} missing sourceRefs")

    report = {
        "schemaVersion": "pano-audio-qa-3",
        "audioRevision": "audio-v4",
        "generatedAt": "2026-12-20",
        "ok": len(errors) == 0,
        "errors": errors,
        "summary": {
            "musicTracks": len(music_rows),
            "ambienceLayers": len(amb_rows),
            "guideStations": sum(1 for r in guide_rows if r["group"] == "station"),
            "guidePois": sum(1 for r in guide_rows if r["group"] == "poi"),
            "guideHistories": sum(1 for r in guide_rows if r["group"] == "history"),
            "guideTriggerCount": sum(1 for r in guide_rows if r["group"] != "history"),
            "guidePoems": len(poems),
            "guidePoemChars": sum(len(p.get("text", "")) for p in poems),
            "guideStationsMatchRouteStations": id_ok,
            "guideAudioTotalSec": round(sum(x["durationSec"] for x in guide_rows), 1),
            "guideStationDurationSec": round(sum(x["durationSec"] for x in guide_rows if x["group"] == "station"), 1),
            "guidePoiDurationSec": round(sum(x["durationSec"] for x in guide_rows if x["group"] == "poi"), 1),
            "guideHistoryDurationSec": round(sum(x["durationSec"] for x in guide_rows if x["group"] == "history"), 1),
            "guideNarrationChars": sum(x["narrationChars"] for x in guide_rows),
            "guideCueCount": sum(x["cues"] for x in guide_rows),
            "guideAnecdoteCount": sum(x["anecdotes"] for x in guide_rows),
            "guideQaCount": sum(x["qa"] for x in guide_rows),
            "faqCount": len(guide.get("faq", [])),
            "musicBytes": sum(x["bytes"] for x in music_rows),
            "ambienceBytes": sum(x["bytes"] for x in amb_rows),
            "guideBytes": sum(x["bytes"] for x in guide_rows),
            "totalBytes": sum(x["bytes"] for x in music_rows) + sum(x["bytes"] for x in amb_rows) + sum(x["bytes"] for x in guide_rows),
            "designLevel": guide.get("designLevel"),
            "culturalReview": guide.get("culturalReview"),
            "voice": guide.get("voice"),
        },
        "music": music_rows,
        "ambience": amb_rows,
        "guide": guide_rows,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print("wrote", OUT)
    print("ok=" + str(report["ok"]), json.dumps(report["summary"], ensure_ascii=False))
    if errors:
        print("ERRORS:", *errors, sep="\n - ")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())