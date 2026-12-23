#!/usr/bin/env python3
"""gen_guide_tts.py — synthesise the 26-station + POI narration audio + subtitle cues.

Input : world-src/audio/taishan-guide.json  (curated scripts incl. pois, design-level)
Output: public/audio/guide/<id>.mp3            (edge-tts, zh-CN-YunyangNeural, -4%)
        public/audio/guide.json               (guide + audio + durationSec + cues)
        public/audio/guide/manifest.json      (file/bytes/sha256/duration/cues only)

Requires network for Microsoft Edge TTS (pip install edge-tts). Re-runnable:
  python scripts/audio/gen_guide_tts.py [--only id] [--voice ...] [--rate -4%]
"""
from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import os
import sys
import time

import edge_tts

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC = os.path.join(ROOT, "world-src", "audio", "taishan-guide.json")
OUT_DIR = os.path.join(ROOT, "public", "audio", "guide")
PUBLIC_GUIDE = os.path.join(ROOT, "public", "audio", "guide.json")
PUBLIC_MANIFEST = os.path.join(OUT_DIR, "manifest.json")
DEFAULT_VOICE = "zh-CN-YunyangNeural"
DEFAULT_RATE = "-4%"


def sec_from_100ns(v: int) -> float:
    return v / 10_000_000.0


async def synth_one(sid: str, text: str, voice: str, rate: str, sem: asyncio.Semaphore) -> dict:
    path = os.path.join(OUT_DIR, sid + ".mp3")
    last_err = None
    for attempt in range(1, 5):
        try:
            async with sem:
                comm = edge_tts.Communicate(text, voice, rate=rate, boundary="SentenceBoundary")
                audio = bytearray()
                boundaries: list[dict] = []
                async for chunk in comm.stream():
                    if chunk["type"] == "audio":
                        audio.extend(chunk["data"])
                    elif chunk["type"] == "SentenceBoundary":
                        boundaries.append({
                            "startMs": round(sec_from_100ns(chunk["offset"]) * 1000),
                            "endMs": round(sec_from_100ns(chunk["offset"] + chunk["duration"]) * 1000),
                            "text": chunk["text"],
                        })
            if len(audio) < 2000:
                raise RuntimeError(f"empty audio ({len(audio)} bytes)")
            with open(path, "wb") as f:
                f.write(audio)
            sha = hashlib.sha256(audio).hexdigest()
            dur = max([c["endMs"] for c in boundaries] or [0]) / 1000.0
            print(f"[guide] {sid}: {dur:.1f}s, {len(audio)/1024:.0f} KB, {len(boundaries)} cues", flush=True)
            return {"id": sid, "audio": f"audio/guide/{sid}.mp3", "durationSec": round(dur, 2),
                    "bytes": len(audio), "sha256": sha, "cues": boundaries,
                    "voice": voice, "rate": rate}
        except Exception as exc:  # network hiccup -> retry with backoff
            last_err = exc
            print(f"[guide] {sid}: attempt {attempt} failed: {exc}", file=sys.stderr, flush=True)
            await asyncio.sleep(1.5 * attempt)
    raise RuntimeError(f"TTS failed for {sid}: {last_err}")


async def run(only: list[str] | None, voice: str, rate: str) -> None:
    guide = json.load(open(SRC, encoding="utf-8"))
    os.makedirs(OUT_DIR, exist_ok=True)
    stations = guide.get("stations", [])
    pois = guide.get("pois", [])
    histories = guide.get("history", [])
    old: dict[str, dict] = {}
    if os.path.exists(PUBLIC_GUIDE):
        try:
            prev = json.load(open(PUBLIC_GUIDE, encoding="utf-8"))
            for s in prev.get("stations", []) + prev.get("pois", []) + prev.get("history", []):
                if "audio" in s and "cues" in s:
                    old[s["id"]] = s
        except Exception:
            old = {}

    items = ([(s["id"], s["narration"]) for s in stations] + [(p["id"], p["narration"]) for p in pois]
             + [(h["id"], h["text"]) for h in histories])
    todo = [(sid, text) for sid, text in items if (not only or sid in only)]
    sem = asyncio.Semaphore(4)
    results = await asyncio.gather(*[synth_one(sid, text, voice, rate, sem) for sid, text in todo])
    by_id = {r["id"]: r for r in results}

    def merged(entries: list[dict]) -> tuple[list[dict], list[dict]]:
        out, man = [], []
        for s in entries:
            r = by_id.get(s["id"])
            if r is None:
                prev = old.get(s["id"], {})
                r = {k: prev.get(k) for k in ("audio", "durationSec", "bytes", "sha256", "cues")}
            if not r.get("audio") or not r.get("cues"):
                raise RuntimeError(f"missing audio/cues for {s['id']}; run without --only")
            row = dict(s)
            row.update({"audio": r["audio"], "durationSec": r["durationSec"], "cues": r["cues"]})
            out.append(row)
            man.append({"id": s["id"], "name": s["name"], "title": s["title"], "stationId": s.get("stationId"),
                        "kind": s.get("kind"), "era": s.get("era"), "x": s.get("x"), "z": s.get("z"), "radiusM": s.get("radiusM", s.get("triggerRadiusM")),
                        "audio": r["audio"], "durationSec": r["durationSec"], "bytes": r["bytes"],
                        "sha256": r["sha256"], "cues": r["cues"]})
        return out, man

    out_st, man_st = merged(stations)
    out_poi, man_poi = merged(pois)
    out_hist, man_hist = merged(histories)
    out_guide = dict(guide)
    out_guide["stations"] = out_st
    out_guide["pois"] = out_poi
    out_guide["history"] = out_hist
    out_guide["voice"] = voice
    out_guide["audio"] = {"voice": voice, "rate": rate, "generator": "edge-tts", "synthetic": True,
                          "note": "合成语音，非真人录音；字幕时间来自 edge-tts SentenceBoundary。"}
    with open(PUBLIC_GUIDE, "w", encoding="utf-8") as f:
        json.dump(out_guide, f, ensure_ascii=False, indent=1)
    manifest = {"schemaVersion": "taishan-guide-audio-2", "audioRevision": "audio-v4", "voice": voice, "rate": rate,
                "generator": "edge-tts", "synthetic": True, "stations": man_st, "pois": man_poi, "history": man_hist}
    with open(PUBLIC_MANIFEST, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1)
    total = sum(x["durationSec"] for x in man_st) + sum(x["durationSec"] for x in man_poi) + sum(x["durationSec"] for x in man_hist)
    print(f"wrote {PUBLIC_GUIDE} ({len(out_st)} stations + {len(out_poi)} pois + {len(out_hist)} history, {total/60:.1f} min audio)")
    print(f"wrote {PUBLIC_MANIFEST}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", action="append", help="re-synthesise only this station/poi id")
    ap.add_argument("--voice", default=DEFAULT_VOICE)
    ap.add_argument("--rate", default=DEFAULT_RATE)
    args = ap.parse_args()
    t0 = time.time()
    asyncio.run(run(args.only, args.voice, args.rate))
    print(f"done in {time.time()-t0:.1f}s")


if __name__ == "__main__":
    main()
