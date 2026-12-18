#!/usr/bin/env python3
"""Download and cache SRTM-derived AWS terrain tiles and Esri World Imagery tiles.

Re-runnable: valid cached tiles are skipped (pass --force to refetch).
  python scripts/terrain/fetch_tiles.py
  python scripts/terrain/fetch_tiles.py --force
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36 shuyou-taishan-terrain/1.0"
)


def tile_list(kind: str) -> list[tuple[int, int, int]]:
    if kind == "elev":
        z, xr, yr = C.Z_ELEV, (C.ELEV_X0, C.ELEV_X1), (C.ELEV_Y0, C.ELEV_Y1)
    else:
        z, xr, yr = C.Z_SAT, (C.SAT_X0, C.SAT_X1), (C.SAT_Y0, C.SAT_Y1)
    return [(z, x, y) for x in range(xr[0], xr[1] + 1) for y in range(yr[0], yr[1] + 1)]


def is_valid_tile(path: Path, kind: str) -> bool:
    if not path.is_file() or path.stat().st_size < 100:
        return False
    try:
        with Image.open(path) as im:
            im.load()
            if im.size != (256, 256):
                return False
            if kind == "elev" and im.mode not in ("RGB", "RGBA"):
                return False
        return True
    except Exception:
        return False


def download_one(kind: str, z: int, x: int, y: int, force: bool = False) -> dict:
    path = C.tile_cache_path(kind, z, x, y)
    if not force and is_valid_tile(path, kind):
        return {"kind": kind, "x": x, "y": y, "status": "cached", "bytes": path.stat().st_size}
    path.parent.mkdir(parents=True, exist_ok=True)
    url = C.tile_url(kind, z, x, y)
    last_err = None
    for attempt in range(1, 6):
        try:
            req = Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*"})
            with urlopen(req, timeout=40) as resp:
                data = resp.read()
            if not data:
                raise ValueError("empty response")
            with Image.open(BytesIO(data)) as im:
                im.load()
                if im.size != (256, 256):
                    raise ValueError(f"unexpected tile size {im.size}")
            tmp = path.with_suffix(path.suffix + ".part")
            tmp.write_bytes(data)
            tmp.replace(path)
            return {"kind": kind, "x": x, "y": y, "status": "downloaded", "bytes": len(data)}
        except HTTPError as exc:
            last_err = f"HTTP {exc.code}"
            if exc.code == 429:
                time.sleep(5 * attempt)
            else:
                time.sleep(1.0 * attempt)
        except (URLError, TimeoutError, ValueError, OSError) as exc:
            last_err = f"{type(exc).__name__}: {exc}"
            time.sleep(1.0 * attempt)
    return {"kind": kind, "x": x, "y": y, "status": "failed", "error": last_err, "url": url}


def run_kind(kind: str, workers: int, force: bool) -> dict:
    tiles = tile_list(kind)
    results: list[dict] = []
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = [pool.submit(download_one, kind, z, x, y, force) for z, x, y in tiles]
        for i, fut in enumerate(as_completed(futures), 1):
            r = fut.result()
            results.append(r)
            if r["status"] == "failed":
                print(f"  [{kind}] FAILED {r['x']},{r['y']}: {r.get('error')}", flush=True)
            elif i % 12 == 0 or i == len(tiles):
                print(f"  [{kind}] {i}/{len(tiles)} tiles", flush=True)
    failed = [r for r in results if r["status"] == "failed"]
    ok = [r for r in results if r["status"] != "failed"]
    return {
        "kind": kind,
        "count": len(tiles),
        "ok": len(ok),
        "downloaded": sum(1 for r in ok if r["status"] == "downloaded"),
        "cached": sum(1 for r in ok if r["status"] == "cached"),
        "failed": failed,
        "bytes": sum(r["bytes"] for r in ok),
        "seconds": round(time.time() - t0, 1),
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--force", action="store_true", help="ignore cached tiles and refetch")
    ap.add_argument("--workers", type=int, default=4)
    args = ap.parse_args()
    print("bbox:", C.BBOX)
    print("elev tiles:", C.ELEV_X0, C.ELEV_X1, C.ELEV_Y0, C.ELEV_Y1)
    print("sat tiles:", C.SAT_X0, C.SAT_X1, C.SAT_Y0, C.SAT_Y1)
    summary = {"fetchedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "kinds": {}}
    for kind in ("elev", "sat"):
        print(f"fetching {kind} ...", flush=True)
        summary["kinds"][kind] = run_kind(kind, args.workers, args.force)
        print(json.dumps({k: v for k, v in summary["kinds"][kind].items() if k != "failed"}, ensure_ascii=False))
    C.CACHE_DIR.mkdir(parents=True, exist_ok=True)
    (C.CACHE_DIR / "fetch_log.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    failed = sum(len(v["failed"]) for v in summary["kinds"].values())
    print("failed:", failed)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
